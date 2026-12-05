import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { parseJobProgress } from "~/lib/json";
import {
  CLOSED,
  PITCH_CHANNELS,
  PITCH_OFFERS,
  PITCH_STATUSES,
  type PitchChannel,
  type PitchOffer,
  asPitchChannel,
  daysSince,
} from "~/lib/pitch";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { getCity } from "~/server/discovery/cities";
import { findBusinessContact } from "~/server/pitches/contact";
import { draftFollowUp, draftPitch } from "~/server/pitches/draft";
import {
  draftCreator,
  mutualsFor,
  newPitchToken,
  presentPitch,
  waitingSince,
} from "~/server/pitches";
import { enqueuePitchPortfolio } from "~/server/pitches/portfolio";

type Db = typeof import("~/server/db").db;

async function requireCreatorId(db: Db, userId: string): Promise<string> {
  const profile = await db.creatorProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Creator profile not found.",
    });
  return profile.id;
}

async function ownPitch(db: Db, creatorId: string, id: string) {
  const pitch = await db.pitch.findUnique({
    where: { id },
    include: { views: true },
  });
  if (!pitch || pitch.creatorId !== creatorId)
    throw new TRPCError({ code: "NOT_FOUND" });
  return pitch;
}

async function requireBusiness(db: Db, id: string) {
  const business = await db.localBusiness.findUnique({ where: { id } });
  if (!business)
    throw new TRPCError({ code: "NOT_FOUND", message: "Business not found." });
  return business;
}

async function present(db: Db, pitch: Awaited<ReturnType<typeof ownPitch>>) {
  const business = await db.localBusiness.findUnique({
    where: { id: pitch.localBusinessId },
    select: { category: true, address: true, tiktokHandle: true },
  });
  return presentPitch(pitch, business);
}

const offerInput = z.enum(PITCH_OFFERS);
const channelInput = z.enum(PITCH_CHANNELS);

/**
 * Cold pitches to local businesses. The creator sends every message
 * themselves; the app drafts it, gives a tracked link, and keeps the pipeline.
 */
export const pitchRouter = createTRPCRouter({
  /** Every pitch, open ones first, most recently touched first. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
    const pitches = await ctx.db.pitch.findMany({
      where: { creatorId },
      include: { views: { select: { via: true, createdAt: true } } },
      orderBy: { statusChangedAt: "desc" },
    });
    const businesses = await ctx.db.localBusiness.findMany({
      where: { id: { in: pitches.map((p) => p.localBusinessId) } },
      select: { id: true, category: true, address: true, tiktokHandle: true },
    });
    const byId = new Map(businesses.map((b) => [b.id, b]));
    const rows = pitches.map((p) =>
      presentPitch(p, byId.get(p.localBusinessId)),
    );
    const open = rows.filter((p) => !CLOSED.includes(p.status));
    const closed = rows.filter((p) => CLOSED.includes(p.status));
    // Things that need the creator's attention float to the top.
    open.sort((a, b) => Number(Boolean(b.nudge)) - Number(Boolean(a.nudge)));
    return {
      pitches: [...open, ...closed],
      needsAction: open.filter((p) => p.nudge || p.status === "DRAFT").length,
    };
  }),

  /** Status of each pitch by business id (badges on local-brand cards). */
  statuses: protectedProcedure.query(async ({ ctx }) => {
    const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
    const pitches = await ctx.db.pitch.findMany({
      where: { creatorId },
      select: { localBusinessId: true, status: true },
    });
    return Object.fromEntries(
      pitches.map((p) => [p.localBusinessId, p.status]),
    );
  }),

  /** The creator's pitch (if any) for one business + any warm-intro path. */
  forBusiness: protectedProcedure
    .input(z.object({ localBusinessId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const [business, pitch, connections] = await Promise.all([
        requireBusiness(ctx.db, input.localBusinessId),
        ctx.db.pitch.findUnique({
          where: {
            creatorId_localBusinessId: {
              creatorId,
              localBusinessId: input.localBusinessId,
            },
          },
          include: { views: true },
        }),
        ctx.db.connection.findMany({
          where: { creatorId },
          select: { otherHandle: true },
        }),
      ]);
      const mutuals = mutualsFor(connections, business.ugcCreators);
      const city = getCity(business.cityKey);
      return {
        pitch: pitch ? presentPitch(pitch, business) : null,
        mutuals,
        introMessage: mutuals[0]
          ? `Hey @${mutuals[0]}! I saw your video about ${business.name}. I make content in ${city?.name ?? "town"} and would love to work with them. Would you be open to introducing me? Happy to send my portfolio.`
          : null,
        hasUgcHistory:
          business.ugcStatus === "CONFIRMED" || business.ugcStatus === "LIKELY",
      };
    }),

  /** Look up contact emails (website → TikTok bio → Google). Cached. */
  findContact: protectedProcedure
    .input(z.object({ localBusinessId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const business = await requireBusiness(ctx.db, input.localBusinessId);
      return findBusinessContact(business);
    }),

  /** Start (or reopen) a pitch: AI-drafts the message for the chosen offer/channel. */
  create: protectedProcedure
    .input(
      z.object({
        localBusinessId: z.string().min(1),
        offer: offerInput,
        channel: channelInput,
        contactEmail: z.string().email().max(200).optional(),
        contactPhone: z.string().min(7).max(40).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const business = await requireBusiness(ctx.db, input.localBusinessId);
      const existing = await ctx.db.pitch.findUnique({
        where: {
          creatorId_localBusinessId: {
            creatorId,
            localBusinessId: business.id,
          },
        },
        include: { views: true },
      });
      if (existing) return present(ctx.db, existing);

      const creator = await draftCreator(creatorId);
      if (!creator) throw new TRPCError({ code: "NOT_FOUND" });
      const draft = await draftPitch({
        creator,
        business,
        offer: input.offer,
        channel: input.channel,
      });
      const pitch = await ctx.db.pitch.create({
        data: {
          creatorId,
          localBusinessId: business.id,
          businessName: business.name,
          offer: input.offer,
          channel: input.channel,
          contactEmail: input.contactEmail ?? null,
          contactPhone: input.contactPhone ?? null,
          subject: draft.subject,
          message: draft.message,
          token: newPitchToken(),
        },
        include: { views: true },
      });
      // Build a portfolio tailored to this business in the background; the
      // tracked link lands on it once it's ready. Best-effort — the pitch works
      // without it (the link falls back to the creator's default portfolio).
      await enqueuePitchPortfolio(pitch.id).catch(() => null);
      const refreshed = await ctx.db.pitch.findUniqueOrThrow({
        where: { id: pitch.id },
        include: { views: true },
      });
      return present(ctx.db, refreshed);
    }),

  /**
   * Build (or rebuild) the portfolio tailored to this pitch's business. The
   * first build happens automatically on `create`; this retries or refreshes.
   */
  generatePortfolio: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ownPitch(ctx.db, creatorId, input.id);
      await enqueuePitchPortfolio(pitch.id);
      const updated = await ctx.db.pitch.findUniqueOrThrow({
        where: { id: pitch.id },
        include: { views: true },
      });
      return present(ctx.db, updated);
    }),

  /** Live progress steps while the tailored portfolio builds. */
  portfolioProgress: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ctx.db.pitch.findFirst({
        where: { id: input.id, creatorId },
        select: { portfolioJobId: true },
      });
      if (!pitch?.portfolioJobId) return { steps: [], error: null };
      const job = await ctx.db.job.findUnique({
        where: { id: pitch.portfolioJobId },
        select: { progress: true, error: true },
      });
      return {
        steps: parseJobProgress(job?.progress).steps,
        error: job?.error ?? null,
      };
    }),

  /** Re-draft a DRAFT pitch (e.g. after changing offer or channel). */
  redraft: protectedProcedure
    .input(
      z.object({
        id: z.string().min(1),
        offer: offerInput.optional(),
        channel: channelInput.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ownPitch(ctx.db, creatorId, input.id);
      const business = await requireBusiness(ctx.db, pitch.localBusinessId);
      const creator = await draftCreator(creatorId);
      if (!creator) throw new TRPCError({ code: "NOT_FOUND" });
      const offer = (input.offer ?? pitch.offer) as PitchOffer;
      const channel = (input.channel ?? pitch.channel) as PitchChannel;
      const draft = await draftPitch({ creator, business, offer, channel });
      // Switching channel: fill in that channel's contact from the (cached) lookup.
      const needsEmail = channel === "EMAIL" && !pitch.contactEmail;
      const needsPhone = channel === "PHONE" && !pitch.contactPhone;
      const contact =
        needsEmail || needsPhone ? await findBusinessContact(business) : null;
      const updated = await ctx.db.pitch.update({
        where: { id: pitch.id },
        data: {
          offer,
          channel,
          subject: draft.subject,
          message: draft.message,
          ...(needsEmail && contact?.emails[0]
            ? { contactEmail: contact.emails[0].email }
            : {}),
          ...(needsPhone && contact?.phones[0]
            ? { contactPhone: contact.phones[0].phone }
            : {}),
        },
        include: { views: true },
      });
      return present(ctx.db, updated);
    }),

  /** Save the creator's edits. */
  update: protectedProcedure
    .input(
      z.object({
        id: z.string().min(1),
        offer: offerInput.optional(),
        channel: channelInput.optional(),
        contactEmail: z.string().email().max(200).nullable().optional(),
        contactPhone: z.string().min(7).max(40).nullable().optional(),
        subject: z.string().max(200).nullable().optional(),
        message: z.string().max(5000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      await ownPitch(ctx.db, creatorId, input.id);
      const { id, ...data } = input;
      const updated = await ctx.db.pitch.update({
        where: { id },
        data,
        include: { views: true },
      });
      return present(ctx.db, updated);
    }),

  /** The creator sent it (or a follow-up): starts/restarts the reply clock. */
  markSent: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ownPitch(ctx.db, creatorId, input.id);
      const now = new Date();
      // First send, or a last try after "no response", (re)opens the pitch;
      // a follow-up on SENT/VIEWED just restarts the reply clock.
      const reopen = pitch.status === "DRAFT" || pitch.status === "NO_RESPONSE";
      const updated = await ctx.db.pitch.update({
        where: { id: pitch.id },
        data: {
          sentAt: now,
          ...(reopen ? { status: "SENT", statusChangedAt: now } : {}),
        },
        include: { views: true },
      });
      return present(ctx.db, updated);
    }),

  /** Move a pitch along. POSTED can carry the finished video's URL. */
  setStatus: protectedProcedure
    .input(
      z.object({
        id: z.string().min(1),
        status: z.enum(PITCH_STATUSES),
        postedUrl: z.string().url().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ownPitch(ctx.db, creatorId, input.id);
      const updated = await ctx.db.pitch.update({
        where: { id: pitch.id },
        data: {
          status: input.status,
          statusChangedAt:
            input.status === pitch.status ? pitch.statusChangedAt : new Date(),
          ...(input.postedUrl ? { postedUrl: input.postedUrl } : {}),
        },
        include: { views: true },
      });

      // A posted video becomes UGC evidence for the business, so other
      // creators who know this creator get a warm-intro path to it.
      if (input.postedUrl) {
        const [creator, business] = await Promise.all([
          ctx.db.creatorProfile.findUnique({
            where: { id: creatorId },
            select: { handleTiktok: true },
          }),
          ctx.db.localBusiness.findUnique({
            where: { id: pitch.localBusinessId },
          }),
        ]);
        if (creator?.handleTiktok && business) {
          const businessHandle = business.igHandle
            ? `@${business.igHandle}`
            : business.tiktokHandle
              ? `@${business.tiktokHandle}`
              : business.name;
          const creatorHandle = `@${creator.handleTiktok.replace(/^@/, "")}`;
          const platform = /instagram\.com/i.test(input.postedUrl)
            ? "INSTAGRAM"
            : "TIKTOK";
          await ctx.db.knownDeal
            .upsert({
              where: {
                businessHandle_creatorHandle_platform_postUrl: {
                  businessHandle,
                  creatorHandle,
                  platform,
                  postUrl: input.postedUrl,
                },
              },
              update: { stage: "ACTIVE" },
              create: {
                businessHandle,
                creatorHandle,
                platform,
                postUrl: input.postedUrl,
                stage: "ACTIVE",
              },
            })
            .catch(() => undefined);
        }
      }
      return present(ctx.db, updated);
    }),

  /** AI-drafted follow-up for a pitch waiting on a reply (not saved). */
  followUp: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const pitch = await ownPitch(ctx.db, creatorId, input.id);
      const business = await requireBusiness(ctx.db, pitch.localBusinessId);
      const creator = await draftCreator(creatorId);
      if (!creator) throw new TRPCError({ code: "NOT_FOUND" });
      const channel = asPitchChannel(pitch.channel);
      const draft = await draftFollowUp({
        creator,
        business,
        offer: pitch.offer as PitchOffer,
        channel,
        original: pitch.message,
        daysSinceSent: daysSince(waitingSince(pitch)),
      });
      const presented = presentPitch(
        { ...pitch, subject: draft.subject, message: draft.message },
        business,
      );
      return {
        subject: presented.filledSubject,
        message: presented.filledMessage,
        ai: draft.ai,
      };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      await ownPitch(ctx.db, creatorId, input.id);
      await ctx.db.pitch.delete({ where: { id: input.id } });
      return { ok: true };
    }),
});
