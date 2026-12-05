import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  parseJobProgress,
  parseJson,
  parseStringArray,
  stringifyJson,
} from "~/lib/json";
import {
  buildBrandPlanPrompt,
  chatMessageSchema,
} from "~/server/agents/brand-plan";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  DISCOVERY_CITIES,
  LOCAL_CATEGORIES,
  localBusinessDetail,
  maybeEnqueueCityDiscovery,
  recommendLocalBusinesses,
} from "~/server/discovery";
import { enqueueJob } from "~/server/jobs/queue";
import { runAgentPrompt } from "~/server/opencode/client";
import { scraperService } from "~/server/scrape";
import {
  importResultSchema,
  importTikTokVideos,
} from "~/server/scrape/import-videos";

const portfolioInput = z.object({
  type: z.enum(["VIDEO", "IMAGE", "PDF", "LINK"]),
  url: z.string().min(1).max(2000),
  thumbnailUrl: z.string().max(2000).optional(),
  title: z.string().max(160).optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
});

type Db = typeof import("~/server/db").db;

async function requireCreatorId(db: Db, userId: string): Promise<string> {
  const profile = await db.creatorProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Creator profile not found. Please sign up as a creator.",
    });
  }
  return profile.id;
}

export const creatorRouter = createTRPCRouter({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    const profile = await ctx.db.creatorProfile.findUnique({
      where: { userId: ctx.session.user.id },
      include: {
        portfolioItems: { orderBy: { createdAt: "desc" } },
        connections: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!profile) return null;

    return {
      ...profile,
      niche: parseStringArray(profile.niche),
      portfolioItems: profile.portfolioItems.map((item) => ({
        ...item,
        tags: parseStringArray(item.tags),
      })),
    };
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(80).optional(),
        handleTiktok: z.string().max(120).optional(),
        bio: z.string().max(2000).optional(),
        niche: z.array(z.string().min(1).max(40)).max(12).optional(),
        city: z.string().max(120).optional(),
        followerCount: z.number().int().min(0).max(2_000_000_000).optional(),
        avgViews: z.number().int().min(0).max(2_000_000_000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { niche, ...rest } = input;
      const profile = await ctx.db.creatorProfile.upsert({
        where: { userId: ctx.session.user.id },
        update: {
          ...rest,
          ...(niche !== undefined ? { niche: stringifyJson(niche) } : {}),
        },
        create: {
          userId: ctx.session.user.id,
          ...rest,
          niche: stringifyJson(niche ?? []),
        },
        select: { id: true },
      });
      // A creator in a supported city (Kingston, ON for now) gets local
      // businesses discovered + UGC-checked in the background, if not fresh.
      if (input.city) {
        await maybeEnqueueCityDiscovery(input.city).catch(() => null);
      }
      return profile;
    }),

  /**
   * Off-platform local businesses in the creator's city that already work
   * with UGC creators (discovered from OSM + ScrapeCreators).
   */
  localBusinesses: protectedProcedure
    .input(
      z
        .object({
          cityKey: z.string().max(60).optional(),
          search: z.string().max(80).optional(),
          category: z.enum(LOCAL_CATEGORIES).optional(),
          take: z.number().int().min(1).max(200).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      return recommendLocalBusinesses(creatorId, input ?? {});
    }),

  /** One local business with every creator video we found for it. */
  localBusiness: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ input }) => {
      const business = await localBusinessDetail(input.id);
      if (!business) throw new TRPCError({ code: "NOT_FOUND" });
      return business;
    }),

  /** Manually (re)start discovery for a picked city, else the creator's city. */
  refreshLocalBusinesses: protectedProcedure
    .input(z.object({ cityKey: z.string().max(60).optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const creator = await ctx.db.creatorProfile.findUnique({
        where: { id: creatorId },
        select: { city: true },
      });
      const jobId = await maybeEnqueueCityDiscovery(
        input?.cityKey ?? creator?.city,
      );
      return { jobId };
    }),

  addPortfolioItem: protectedProcedure
    .input(portfolioInput)
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const item = await ctx.db.portfolioItem.create({
        data: {
          creatorId,
          type: input.type,
          url: input.url,
          thumbnailUrl: input.thumbnailUrl,
          title: input.title,
          description: input.description,
          tags: stringifyJson(input.tags ?? []),
        },
      });
      return { ...item, tags: parseStringArray(item.tags) };
    }),

  removePortfolioItem: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const item = await ctx.db.portfolioItem.findFirst({
        where: { id: input.id, creatorId },
        select: { id: true },
      });
      if (!item) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.portfolioItem.delete({ where: { id: item.id } });
      return { ok: true };
    }),

  /**
   * Bulk-import scraped TikTok videos into the portfolio. Dedupes by URL so
   * re-running a scrape never creates duplicates. Videos are created as VIDEO
   * items with the poster as the thumbnail (so the grid never loads the video).
   *
   * Per-video stats (views/likes/shares/postedAt) are cached on the item and
   * refreshed on re-import; account totals are cached on the CreatorProfile.
   */
  importPortfolioItems: protectedProcedure
    .input(
      z.object({
        items: z
          .array(
            z.object({
              url: z.string().min(1).max(2000),
              thumbnailUrl: z.string().max(2000).optional(),
              title: z.string().max(200).optional(),
              caption: z.string().max(2000).optional(),
              tags: z.array(z.string().max(40)).max(20).optional(),
              views: z.number().int().min(0).optional(),
              likes: z.number().int().min(0).optional(),
              shares: z.number().int().min(0).optional(),
              postedAt: z.string().max(40).optional(),
            }),
          )
          .max(100),
        account: z
          .object({
            followerCount: z.number().int().min(0).optional(),
            followingCount: z.number().int().min(0).optional(),
            avgViews: z.number().int().min(0).optional(),
            totalVideos: z.number().int().min(0).optional(),
            totalLikes: z.number().int().min(0).optional(),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      return importTikTokVideos(ctx.db, creatorId, input.items, input.account);
    }),

  /**
   * Queue a full TikTok import for an existing creator (the profile editor's
   * "Import from TikTok" button). Saves the handle and runs the same
   * `IMPORT_TIKTOK_VIDEOS` job onboarding uses; the client polls
   * `tiktokImportStatus` for live per-video progress.
   */
  importTikTok: protectedProcedure
    .input(z.object({ handle: z.string().min(1).max(120) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const raw = input.handle.trim().replace(/^@/, "");
      if (!raw) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter your TikTok handle.",
        });
      }
      const handle = `@${raw}`;
      await ctx.db.creatorProfile.update({
        where: { id: creatorId },
        data: { handleTiktok: handle },
      });
      const job = await enqueueJob("IMPORT_TIKTOK_VIDEOS", {
        creatorId,
        handle,
      });
      return { jobId: job.id };
    }),

  /**
   * Start onboarding: save the handle, seed the profile from a fast bio-only
   * scrape (so the plan chat has context), and queue the 100-video import as a
   * background job. The job is polled via `tiktokImportStatus`.
   */
  startTikTokOnboarding: protectedProcedure
    .input(z.object({ handle: z.string().min(1).max(120) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const raw = input.handle.trim().replace(/^@/, "");
      if (!raw) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter your TikTok handle.",
        });
      }
      const handle = `@${raw}`;

      await ctx.db.creatorProfile.update({
        where: { id: creatorId },
        data: { handleTiktok: handle },
      });

      // Kick off the 100-video import first so the background work starts
      // immediately while the user reads the next step.
      const job = await enqueueJob("IMPORT_TIKTOK_VIDEOS", {
        creatorId,
        handle,
      });

      // Best-effort profile seed; never block onboarding if the scrape fails.
      // Only use the fast deterministic API path here — the browser-agent
      // fallback is far too slow to await inside a step transition.
      let displayName: string | undefined;
      let bio: string | undefined;
      let degraded = false;
      let note: string | undefined;
      if (process.env.SCRAPECREATORS_API_KEY) {
        try {
          const profile = await scraperService.tiktok(handle, {
            bioOnly: true,
          });
          displayName = profile.displayName;
          bio = profile.bio;
          degraded = profile.degraded ?? false;
          note = profile.note;
          const seed: { bio?: string; followerCount?: number } = {};
          if (profile.bio) seed.bio = profile.bio;
          if (profile.followerCount !== undefined) {
            seed.followerCount = profile.followerCount;
          }
          if (Object.keys(seed).length) {
            await ctx.db.creatorProfile.update({
              where: { id: creatorId },
              data: seed,
            });
          }
        } catch {
          // Prefill is best-effort; the chat still works with what exists.
        }
      }

      return { jobId: job.id, displayName, bio, degraded, note };
    }),

  /** Poll a background TikTok import for its live progress. */
  tiktokImportStatus: protectedProcedure
    .input(z.object({ jobId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const job = await ctx.db.job.findUnique({ where: { id: input.jobId } });
      if (!job) return null;
      const payload = parseJson(
        job.payload,
        z.object({ creatorId: z.string().optional() }),
        {},
      );
      if (payload.creatorId !== creatorId) return null;
      return {
        status: job.status,
        error: job.error,
        steps: parseJobProgress(job.progress).steps,
        result: parseJson(job.result, importResultSchema.nullable(), null),
      };
    }),

  /** The cities we support for local-business discovery (onboarding picker). */
  discoveryCities: protectedProcedure.query(() =>
    DISCOVERY_CITIES.map((city) => ({
      key: city.key,
      name: city.name,
      region: city.region,
    })),
  ),

  /** Try to prefill the profile from a live TikTok scrape. */
  previewSocial: protectedProcedure
    .input(z.object({ handle: z.string().min(1).max(120) }))
    .mutation(async ({ input }) => {
      return scraperService.tiktok(input.handle);
    }),

  /** Save the creator's Personal Brand Plan. */
  updateBrandPlan: protectedProcedure
    .input(z.object({ plan: z.string().max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      await ctx.db.creatorProfile.update({
        where: { id: creatorId },
        data: { brandPlan: input.plan.trim() || null },
      });
      return { ok: true };
    }),

  /** One turn of the brand-plan coaching chat. */
  brandPlanChat: protectedProcedure
    .input(
      z.object({
        messages: z.array(chatMessageSchema).min(1).max(40),
        currentPlan: z.string().max(4000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireCreatorId(ctx.db, ctx.session.user.id);
      const profile = await ctx.db.creatorProfile.findUnique({
        where: { userId: ctx.session.user.id },
        select: {
          name: true,
          niche: true,
          bio: true,
          city: true,
          followerCount: true,
          avgViews: true,
        },
      });
      const prompt = buildBrandPlanPrompt({
        name: profile?.name ?? null,
        niche: profile ? parseStringArray(profile.niche).join(", ") : "",
        bio: profile?.bio ?? null,
        city: profile?.city ?? null,
        followerCount: profile?.followerCount ?? null,
        avgViews: profile?.avgViews ?? null,
        currentPlan: input.currentPlan,
        messages: input.messages,
      });
      try {
        const reply = await runAgentPrompt(prompt, 60_000);
        return {
          reply:
            reply.trim() ||
            "Tell me a bit more about the brands you'd love to work with.",
        };
      } catch {
        return {
          reply:
            "I couldn't reach the assistant just now — try again in a moment.",
        };
      }
    }),

  addConnection: protectedProcedure
    .input(
      z.object({
        otherHandle: z.string().min(1).max(120),
        platform: z.enum(["INSTAGRAM", "TIKTOK"]),
        displayName: z.string().max(120).optional(),
        isMutual: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      return ctx.db.connection.upsert({
        where: {
          creatorId_platform_otherHandle: {
            creatorId,
            platform: input.platform,
            otherHandle: input.otherHandle,
          },
        },
        update: {
          displayName: input.displayName,
          isMutual: input.isMutual,
        },
        create: {
          creatorId,
          otherHandle: input.otherHandle,
          platform: input.platform,
          displayName: input.displayName,
          isMutual: input.isMutual,
        },
      });
    }),
});
