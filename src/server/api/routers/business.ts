import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  businessSummarySchema,
  parseJobProgress,
  parseJson,
  stringifyJson,
} from "~/lib/json";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { enqueueJob } from "~/server/jobs/queue";

type Db = typeof import("~/server/db").db;

async function requireBusinessId(db: Db, userId: string): Promise<string> {
  const profile = await db.businessProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Business profile not found. Please sign up as a business.",
    });
  }
  return profile.id;
}

const profileInput = z.object({
  name: z.string().min(1).max(120).optional(),
  igHandle: z.string().max(160).optional(),
  tiktokHandle: z.string().max(160).optional(),
  websiteUrl: z.string().max(2000).optional(),
  mapsUrl: z.string().max(2000).optional(),
  category: z.string().max(80).optional(),
  city: z.string().max(120).optional(),
  budgetMin: z.number().int().min(0).max(1_000_000).optional(),
  budgetMax: z.number().int().min(0).max(1_000_000).optional(),
});

export const businessRouter = createTRPCRouter({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    const profile = await ctx.db.businessProfile.findUnique({
      where: { userId: ctx.session.user.id },
      include: { answers: { orderBy: { createdAt: "asc" } } },
    });
    if (!profile) return null;
    return {
      ...profile,
      summary: parseJson(profile.summary, businessSummarySchema, {}),
    };
  }),

  updateProfile: protectedProcedure
    .input(profileInput)
    .mutation(async ({ ctx, input }) => {
      const profile = await ctx.db.businessProfile.upsert({
        where: { userId: ctx.session.user.id },
        update: input,
        create: {
          userId: ctx.session.user.id,
          name: input.name ?? ctx.session.user.name ?? "My business",
          ...input,
        },
        select: { id: true },
      });
      return profile;
    }),

  addAnswer: protectedProcedure
    .input(
      z.object({
        question: z.string().min(1).max(300),
        answer: z.string().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const businessId = await requireBusinessId(ctx.db, ctx.session.user.id);
      return ctx.db.businessAnswer.create({
        data: { businessId, question: input.question, answer: input.answer },
      });
    }),

  /** Kick off AI discovery: summary + ranked matches. */
  startDiscovery: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await ctx.db.businessProfile.findUnique({
      where: { userId: ctx.session.user.id },
      select: { id: true },
    });
    if (!profile) throw new TRPCError({ code: "NOT_FOUND" });

    const matches = await enqueueJob("GENERATE_MATCHES", {
      businessId: profile.id,
    });
    const summary = await enqueueJob("SUMMARIZE_BUSINESS", {
      businessId: profile.id,
    });

    return { jobs: [matches.id, summary.id] };
  }),

  /** Best-effort: scrape the business's Instagram + website for enrichment. */
  enrichFromSocial: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await ctx.db.businessProfile.findUnique({
      where: { userId: ctx.session.user.id },
      select: {
        id: true,
        igHandle: true,
        tiktokHandle: true,
        websiteUrl: true,
      },
    });
    if (!profile) throw new TRPCError({ code: "NOT_FOUND" });

    const jobs: string[] = [];
    if (profile.igHandle) {
      const job = await enqueueJob("SCRAPE_INSTAGRAM", {
        businessId: profile.id,
        handle: profile.igHandle,
      });
      jobs.push(job.id);
    }
    if (profile.tiktokHandle) {
      const job = await enqueueJob("SCRAPE_TIKTOK", {
        businessId: profile.id,
        handle: profile.tiktokHandle,
      });
      jobs.push(job.id);
    }
    if (profile.websiteUrl) {
      const job = await enqueueJob("SCRAPE_WEBSITE", {
        businessId: profile.id,
        url: profile.websiteUrl,
      });
      jobs.push(job.id);
    }
    return { jobs };
  }),

  listMatches: protectedProcedure.query(async ({ ctx }) => {
    const businessId = await requireBusinessId(ctx.db, ctx.session.user.id);
    const matches = await ctx.db.match.findMany({
      where: { businessId },
      orderBy: { score: "desc" },
      include: {
        creator: {
          include: {
            user: { select: { username: true, name: true } },
            _count: { select: { portfolioItems: true } },
          },
        },
      },
    });

    return matches.map((match) => ({
      id: match.id,
      score: match.score,
      reason: match.reason,
      status: match.status,
      creator: {
        id: match.creator.id,
        name:
          match.creator.name ??
          match.creator.user.name ??
          match.creator.user.username,
        handleIg: match.creator.handleIg,
        handleTiktok: match.creator.handleTiktok,
        city: match.creator.city,
        followerCount: match.creator.followerCount,
        avgViews: match.creator.avgViews,
        portfolioCount: match.creator._count.portfolioItems,
      },
    }));
  }),

  updateMatchStatus: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        status: z.enum(["SUGGESTED", "CONTACTED", "ACCEPTED", "DECLINED"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const businessId = await requireBusinessId(ctx.db, ctx.session.user.id);
      const match = await ctx.db.match.findFirst({
        where: { id: input.id, businessId },
        select: { id: true },
      });
      if (!match) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.db.match.update({
        where: { id: match.id },
        data: { status: input.status },
      });
    }),

  discoveryStatus: protectedProcedure.query(async ({ ctx }) => {
    const businessId = await requireBusinessId(ctx.db, ctx.session.user.id);
    const rows = await ctx.db.job.findMany({
      where: { payload: { contains: businessId } },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        type: true,
        status: true,
        error: true,
        progress: true,
        createdAt: true,
      },
    });
    const jobs = rows.map((job) => ({
      id: job.id,
      type: job.type,
      status: job.status,
      error: job.error,
      createdAt: job.createdAt,
      progress: parseJobProgress(job.progress),
    }));
    const running = jobs.some(
      (job) => job.status === "PENDING" || job.status === "RUNNING",
    );
    return { jobs, running };
  }),
});
