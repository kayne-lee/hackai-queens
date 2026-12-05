import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  parseJson,
  parseStringArray,
  portfolioThemeSchema,
  stringifyJson,
  zPortfolioSections,
  type PortfolioSection,
  type PortfolioTheme,
} from "~/lib/json";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "~/server/api/trpc";

type Db = typeof import("~/server/db").db;

const PALETTES: Record<string, Required<Pick<PortfolioTheme, "background" | "foreground" | "accent">>> = {
  cool_sky: { background: "#deeefa", foreground: "#082338", accent: "#5aa9e6" },
  sky_blue: { background: "#e6f4fe", foreground: "#042d48", accent: "#7fc8f8" },
  royal_gold: { background: "#fffade", foreground: "#453a00", accent: "#ffe45e" },
  rose_kiss: { background: "#ffdfe9", foreground: "#460015", accent: "#ff6392" },
};

const TEMPLATES = ["classic", "bold", "minimal"] as const;
type TemplateId = (typeof TEMPLATES)[number];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40) || "creator";
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 7);
}

async function requireCreator(db: Db, userId: string) {
  const creator = await db.creatorProfile.findUnique({
    where: { userId },
    include: { user: { select: { username: true, name: true } } },
  });
  if (!creator) throw new TRPCError({ code: "NOT_FOUND" });
  return creator;
}

function buildSections(input: {
  about: string;
  itemIds: string[];
  followers?: number | null;
  avgViews?: number | null;
  brands: string[];
  handle: string;
}): PortfolioSection[] {
  return [
    { id: "about", type: "about", title: "About", body: input.about },
    {
      id: "work",
      type: "videos",
      title: "Selected work",
      itemIds: input.itemIds.slice(0, 10),
    },
    // Only show reach we actually know ("— followers" reads as broken).
    ...(input.followers != null || input.avgViews != null
      ? [
          {
            id: "stats",
            type: "stats" as const,
            title: "Reach",
            body: [
              input.followers != null &&
                `${input.followers.toLocaleString()} followers`,
              input.avgViews != null &&
                `${input.avgViews.toLocaleString()} avg views`,
            ]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : []),
    ...(input.brands.length
      ? [
          {
            id: "brands",
            type: "brands" as const,
            title: "Brands I've worked with",
            body: input.brands.join(", "),
          },
        ]
      : []),
    {
      id: "contact",
      type: "contact",
      title: "Work with me",
      body: `DM ${input.handle} or reply to this link.`,
    },
  ];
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

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const portfolio = await ctx.db.dynamicPortfolio.findFirst({
        where: { id: input.id, creatorId: creator.id },
      });
      if (!portfolio) throw new TRPCError({ code: "NOT_FOUND" });
      return {
        ...portfolio,
        theme: parseJson(portfolio.theme, portfolioThemeSchema, {}),
        sections: parseJson(portfolio.sections, zPortfolioSections, []),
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
      if (!portfolio || !portfolio.published) return null;

      return {
        slug: portfolio.slug,
        title: portfolio.title,
        templateId: portfolio.templateId,
        theme: parseJson(portfolio.theme, portfolioThemeSchema, {}),
        sections: parseJson(portfolio.sections, zPortfolioSections, []),
        creator: {
          name: portfolio.creator.name ?? portfolio.creator.user.name ?? portfolio.creator.user.username,
          username: portfolio.creator.user.username,
          handleIg: portfolio.creator.handleIg,
          handleTiktok: portfolio.creator.handleTiktok,
          city: portfolio.creator.city,
          followerCount: portfolio.creator.followerCount,
          avgViews: portfolio.creator.avgViews,
          brandPlan: portfolio.creator.brandPlan,
        },
        items: portfolio.creator.portfolioItems.map((item) => ({
          id: item.id,
          type: item.type,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl,
          title: item.title,
          description: item.description,
          tags: parseStringArray(item.tags),
        })),
      };
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().max(160).optional(),
        templateId: z.string().max(40).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const items = await ctx.db.portfolioItem.findMany({
        where: { creatorId: creator.id },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });

      const templateId = TEMPLATES.includes(input.templateId as TemplateId)
        ? (input.templateId as TemplateId)
        : "classic";

      const sections = buildSections({
        about:
          creator.bio ??
          `Hi, I'm ${creator.name ?? creator.user.username}. I make short-form UGC for local brands.`,
        itemIds: items.map((item) => item.id),
        followers: creator.followerCount,
        avgViews: creator.avgViews,
        brands: [],
        handle: creator.handleTiktok ?? creator.handleIg ?? creator.user.username,
      });

      const portfolio = await ctx.db.dynamicPortfolio.create({
        data: {
          creatorId: creator.id,
          title: input.title ?? `${creator.name ?? "My"} portfolio`,
          templateId,
          slug: `${slugify(creator.user.username)}-${shortId()}`,
          theme: stringifyJson({ ...PALETTES.cool_sky, palette: "cool_sky" }),
          sections: stringifyJson(sections),
        },
      });

      return { id: portfolio.id, slug: portfolio.slug };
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
