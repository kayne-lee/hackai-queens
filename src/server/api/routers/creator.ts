import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  businessSummarySchema,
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
  creatorCity,
  LOCAL_CATEGORIES,
  localBusinessDetail,
  maybeEnqueueCityDiscovery,
  recommendLocalBusinesses,
} from "~/server/discovery";
import { runAgentPrompt } from "~/server/opencode/client";
import { scraperService } from "~/server/scrape";

const portfolioInput = z.object({
  type: z.enum(["VIDEO", "IMAGE", "PDF", "LINK"]),
  url: z.string().min(1).max(2000),
  thumbnailUrl: z.string().max(2000).optional(),
  title: z.string().max(160).optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
});

type Db = typeof import("~/server/db").db;

/** Parse an ISO date string from a scrape; invalid/empty → undefined. */
function toDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time);
}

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

  /**
   * Businesses on the platform looking for creators. Ones that matched this
   * creator come first (by score); the rest follow, same city first.
   */
  platformBrands: protectedProcedure.query(async ({ ctx }) => {
    const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
    const [creator, located, businesses] = await Promise.all([
      ctx.db.creatorProfile.findUnique({ where: { id: creatorId }, select: { city: true } }),
      creatorCity(creatorId),
      ctx.db.businessProfile.findMany({
        include: { matches: { where: { creatorId } } },
        take: 100,
      }),
    ]);
    // Profile city, else the city inferred from their video hashtags.
    const city = (creator?.city ?? located?.city.name ?? "").toLowerCase().split(",")[0]?.trim();

    return businesses
      .map((business) => {
        const match = business.matches[0];
        const summary = parseJson(business.summary, businessSummarySchema, {});
        return {
          id: business.id,
          name: business.name,
          category: business.category,
          city: business.city,
          igHandle: business.igHandle,
          websiteUrl: business.websiteUrl,
          budgetMin: business.budgetMin,
          budgetMax: business.budgetMax,
          lookingFor: summary.targetCreator ?? null,
          about: summary.summary ?? null,
          match: match ? { score: match.score, reason: match.reason, status: match.status } : null,
          sameCity: Boolean(city) && (business.city ?? "").toLowerCase().startsWith(city ?? ""),
        };
      })
      // Only brands that matched this creator or are in their city.
      .filter((brand) => brand.match !== null || brand.sameCity)
      .sort(
        (a, b) =>
          (b.match?.score ?? -1) - (a.match?.score ?? -1) || Number(b.sameCity) - Number(a.sameCity),
      );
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
      const jobId = await maybeEnqueueCityDiscovery(input?.cityKey ?? creator?.city);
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
      const existing = await ctx.db.portfolioItem.findMany({
        where: { creatorId },
        select: { id: true, url: true, thumbnailUrl: true },
      });
      const byUrl = new Map(existing.map((item) => [item.url, item]));

      const creates = [];
      const updates = [];
      const touched = new Set<string>();

      for (const item of input.items.slice(0, 100)) {
        if (!item.url || touched.has(item.url)) continue;
        touched.add(item.url);

        const localThumb = item.thumbnailUrl?.startsWith("/uploads/")
          ? item.thumbnailUrl
          : undefined;
        const postedAt = toDate(item.postedAt);
        const current = byUrl.get(item.url);

        if (current) {
          // Already imported: refresh stats + a stale CDN thumbnail.
          const data: {
            thumbnailUrl?: string;
            views?: number;
            likes?: number;
            shares?: number;
            postedAt?: Date;
          } = {};
          if (localThumb && localThumb !== current.thumbnailUrl) {
            data.thumbnailUrl = localThumb;
          }
          if (item.views !== undefined) data.views = item.views;
          if (item.likes !== undefined) data.likes = item.likes;
          if (item.shares !== undefined) data.shares = item.shares;
          if (postedAt) data.postedAt = postedAt;
          if (Object.keys(data).length) {
            updates.push(
              ctx.db.portfolioItem.update({ where: { id: current.id }, data }),
            );
          }
          continue;
        }

        const label = (item.title ?? item.caption ?? "").slice(0, 160);
        creates.push(
          ctx.db.portfolioItem.create({
            data: {
              creatorId,
              type: "VIDEO",
              url: item.url,
              thumbnailUrl: item.thumbnailUrl,
              title: label || undefined,
              description: item.caption,
              tags: stringifyJson(item.tags ?? []),
              views: item.views,
              likes: item.likes,
              shares: item.shares,
              postedAt,
            },
          }),
        );
      }

      if (creates.length || updates.length) {
        await ctx.db.$transaction([...creates, ...updates]);
      }

      // Cache the account-level statistics from the same scrape.
      const account = input.account;
      if (account && Object.values(account).some((value) => typeof value === "number")) {
        await ctx.db.creatorProfile.update({
          where: { id: creatorId },
          data: {
            followerCount: account.followerCount,
            followingCount: account.followingCount,
            avgViews: account.avgViews,
            totalVideos: account.totalVideos,
            totalLikes: account.totalLikes,
            statsUpdatedAt: new Date(),
          },
        });
      }

      return { imported: creates.length, updated: updates.length };
    }),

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
          followerCount: true,
          avgViews: true,
        },
      });
      const prompt = buildBrandPlanPrompt({
        name: profile?.name ?? null,
        niche: profile ? parseStringArray(profile.niche).join(", ") : "",
        bio: profile?.bio ?? null,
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
          reply: "I couldn't reach the assistant just now — try again in a moment.",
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
