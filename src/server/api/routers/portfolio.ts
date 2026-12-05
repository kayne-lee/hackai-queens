import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  parseJson,
  parseStringArray,
  portfolioThemeSchema,
  stringifyJson,
  zPortfolioSections,
} from "~/lib/json";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { createTailoredPortfolio } from "~/server/portfolio/generate";

type Db = typeof import("~/server/db").db;

async function requireCreator(db: Db, userId: string) {
  const creator = await db.creatorProfile.findUnique({
    where: { userId },
    include: { user: { select: { username: true, name: true } } },
  });
  if (!creator) throw new TRPCError({ code: "NOT_FOUND" });
  return creator;
}

export const portfolioRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    const portfolios = await ctx.db.dynamicPortfolio.findMany({
      where: { creatorId: creator.id },
      orderBy: { createdAt: "desc" },
    });
    return portfolios.map((portfolio) => ({
      id: portfolio.id,
      slug: portfolio.slug,
      title: portfolio.title,
      templateId: portfolio.templateId,
      createdAt: portfolio.createdAt,
    }));
  }),

  /** Off-platform brands a creator can tailor a portfolio for. */
  brandTargets: protectedProcedure.query(async ({ ctx }) => {
    const businesses = await ctx.db.localBusiness.findMany({
      where: { ugcStatus: { in: ["CONFIRMED", "LIKELY"] } },
      select: { id: true, name: true, category: true, cityKey: true },
      orderBy: { name: "asc" },
      take: 200,
    });
    return businesses.map((business) => ({
      id: business.id,
      name: business.name,
      category: business.category,
      city: business.cityKey,
    }));
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const portfolio = await ctx.db.dynamicPortfolio.findFirst({
        where: { id: input.id, creatorId: creator.id },
      });
      if (!portfolio) throw new TRPCError({ code: "NOT_FOUND" });

      const items = await ctx.db.portfolioItem.findMany({
        where: { creatorId: creator.id },
        orderBy: { createdAt: "desc" },
      });

      return {
        id: portfolio.id,
        slug: portfolio.slug,
        title: portfolio.title,
        templateId: portfolio.templateId,
        published: portfolio.published,
        theme: parseJson(portfolio.theme, portfolioThemeSchema, {}),
        sections: parseJson(portfolio.sections, zPortfolioSections, []),
        creator: {
          name: creator.name ?? creator.user.name ?? creator.user.username,
          handleTiktok: creator.handleTiktok,
          handleIg: creator.handleIg,
          city: creator.city,
          followerCount: creator.followerCount,
          avgViews: creator.avgViews,
          totalVideos: creator.totalVideos,
          totalLikes: creator.totalLikes,
        },
        items: items.map((item) => ({
          id: item.id,
          type: item.type,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl,
          title: item.title,
          description: item.description,
          tags: parseStringArray(item.tags),
          views: item.views,
          likes: item.likes,
          shares: item.shares,
        })),
      };
    }),

  getBySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      const portfolio = await ctx.db.dynamicPortfolio.findUnique({
        where: { slug: input.slug },
        include: {
          creator: {
            include: {
              user: { select: { username: true, name: true } },
              portfolioItems: true,
            },
          },
        },
      });
      if (!portfolio?.published) return null;

      return {
        slug: portfolio.slug,
        title: portfolio.title,
        templateId: portfolio.templateId,
        theme: parseJson(portfolio.theme, portfolioThemeSchema, {}),
        sections: parseJson(portfolio.sections, zPortfolioSections, []),
        creator: {
          name:
            portfolio.creator.name ??
            portfolio.creator.user.name ??
            portfolio.creator.user.username,
          username: portfolio.creator.user.username,
          handleIg: portfolio.creator.handleIg,
          handleTiktok: portfolio.creator.handleTiktok,
          city: portfolio.creator.city,
          followerCount: portfolio.creator.followerCount,
          avgViews: portfolio.creator.avgViews,
          totalVideos: portfolio.creator.totalVideos,
          totalLikes: portfolio.creator.totalLikes,
        },
        items: portfolio.creator.portfolioItems.map((item) => ({
          id: item.id,
          type: item.type,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl,
          title: item.title,
          description: item.description,
          tags: parseStringArray(item.tags),
          views: item.views,
          likes: item.likes,
          shares: item.shares,
        })),
      };
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().max(160).optional(),
        templateId: z.string().max(40).optional(),
        /** Guided flow: tailor the intro for this off-platform brand. */
        brandName: z.string().max(120).optional(),
        /** Ordered selection of portfolio item ids (defaults to all). */
        itemIds: z.array(z.string()).max(100).optional(),
        palette: z.string().max(40).optional(),
        font: z.string().max(40).optional(),
        /** Section toggles from "What should the page include?". */
        include: z
          .object({
            about: z.boolean().optional(),
            stats: z.boolean().optional(),
            charts: z.boolean().optional(),
            brands: z.boolean().optional(),
            contact: z.boolean().optional(),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      return createTailoredPortfolio({
        creatorId: creator.id,
        title: input.title,
        brandName: input.brandName,
        itemIds: input.itemIds,
        include: input.include,
        templateId: input.templateId,
        palette: input.palette,
        font: input.font,
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().max(160).optional(),
        templateId: z.string().max(40).optional(),
        theme: portfolioThemeSchema.optional(),
        sections: zPortfolioSections.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const existing = await ctx.db.dynamicPortfolio.findFirst({
        where: { id: input.id, creatorId: creator.id },
        select: { id: true },
      });
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });

      return ctx.db.dynamicPortfolio.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          templateId: input.templateId,
          theme: input.theme ? stringifyJson(input.theme) : undefined,
          sections: input.sections ? stringifyJson(input.sections) : undefined,
        },
        select: { id: true, slug: true },
      });
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const existing = await ctx.db.dynamicPortfolio.findFirst({
        where: { id: input.id, creatorId: creator.id },
        select: { id: true },
      });
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.dynamicPortfolio.delete({ where: { id: existing.id } });
      return { ok: true };
    }),
});
