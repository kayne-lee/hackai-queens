import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  businessSummarySchema,
  extractJson,
  parseJson,
  parseStringArray,
  portfolioThemeSchema,
  stringifyJson,
  zPortfolioSections,
  type PortfolioSection,
} from "~/lib/json";
import { paletteValues } from "~/lib/palettes";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "~/server/api/trpc";
import { runAgentPrompt } from "~/server/opencode/client";

type Db = typeof import("~/server/db").db;

const TEMPLATES = ["classic", "studio", "editorial"] as const;
type TemplateId = (typeof TEMPLATES)[number];

/** Accept the legacy "figma" id (maps to "studio"); fall back to classic. */
function normalizeTemplate(value: string | undefined): TemplateId {
  if (value === "figma") return "studio";
  return TEMPLATES.includes(value as TemplateId)
    ? (value as TemplateId)
    : "classic";
}

const tailoringSchema = z.object({
  templateId: z.string().optional(),
  palette: z.string().optional(),
  about: z.string().optional(),
  itemOrder: z.array(z.string()).optional(),
});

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

function compact(value: number | null | undefined): string {
  if (value == null) return "—";
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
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
  totalVideos?: number | null;
  totalLikes?: number | null;
  brands: string[];
  handle: string;
}): PortfolioSection[] {
  const itemIds = input.itemIds.slice(0, 10);
  const metrics = [
    input.followers != null && {
      label: "Followers",
      value: compact(input.followers),
    },
    input.avgViews != null && {
      label: "Avg views",
      value: compact(input.avgViews),
    },
    input.totalVideos != null && {
      label: "Videos",
      value: compact(input.totalVideos),
    },
    input.totalLikes != null && {
      label: "Total likes",
      value: compact(input.totalLikes),
    },
  ].filter((metric): metric is { label: string; value: string } => Boolean(metric));

  return [
    { id: "about", type: "about", title: "About", body: input.about },
    {
      id: "work",
      type: "videos",
      title: "Selected work",
      itemIds,
    },
    {
      id: "stats",
      type: "stats",
      title: "Reach",
      body: `${input.followers?.toLocaleString() ?? "—"} followers · ${
        input.avgViews?.toLocaleString() ?? "—"
      } avg views`,
      metrics,
    },
    // Performance/charts hidden for now (kept in the schema for later).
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
      businessId: portfolio.businessId,
      createdAt: portfolio.createdAt,
    }));
  }),

  listBusinesses: publicProcedure.query(async ({ ctx }) => {
    return ctx.db.businessProfile.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, category: true, city: true },
    });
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
          name: portfolio.creator.name ?? portfolio.creator.user.name ?? portfolio.creator.user.username,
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
        /** Guided flow: target this business (tailors intro + recommendations). */
        businessId: z.string().optional(),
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
      const allItems = await ctx.db.portfolioItem.findMany({
        where: { creatorId: creator.id },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      const known = new Set(allItems.map((item) => item.id));
      const chosen = (input.itemIds ?? []).filter((id) => known.has(id));
      const itemIds = (chosen.length
        ? chosen
        : allItems.map((item) => item.id)
      ).slice(0, 100);

      const business = input.businessId
        ? await ctx.db.businessProfile.findUnique({
            where: { id: input.businessId },
            select: { id: true, name: true },
          })
        : null;

      const niche = parseStringArray(creator.niche).join(" & ");
      const about = business
        ? `Hi ${business.name}! I'm ${
            creator.name ?? creator.user.username
          }, a ${niche || "UGC"} creator. Here's work that fits your brand.`
        : (creator.bio ??
          `Hi, I'm ${creator.name ?? creator.user.username}. I make short-form UGC for local brands.`);

      let brands: string[] = [];
      if (input.include?.brands) {
        const handle = (
          creator.handleTiktok ??
          creator.handleIg ??
          ""
        ).replace(/^@/, "");
        const deals = handle
          ? await ctx.db.knownDeal.findMany({
              where: { creatorHandle: { contains: handle } },
              select: { businessHandle: true },
            })
          : [];
        brands = [...new Set(deals.map((deal) => deal.businessHandle))].slice(0, 8);
      }

      const base = buildSections({
        about,
        itemIds,
        followers: creator.followerCount,
        avgViews: creator.avgViews,
        totalVideos: creator.totalVideos,
        totalLikes: creator.totalLikes,
        brands,
        handle: creator.handleTiktok ?? creator.handleIg ?? creator.user.username,
      });

      const include = input.include;
      const sections = include
        ? base.filter((section) => {
            const toggle = include[section.type as keyof typeof include];
            return toggle ?? true;
          })
        : base;

      const templateId = normalizeTemplate(input.templateId);
      const theme = {
        ...paletteValues(input.palette ?? "cool_sky"),
        ...(input.font ? { font: input.font } : {}),
      };

      const portfolio = await ctx.db.dynamicPortfolio.create({
        data: {
          creatorId: creator.id,
          businessId: business?.id,
          title:
            input.title ??
            (business ? `For ${business.name}` : `${creator.name ?? "My"} portfolio`),
          templateId,
          slug: `${slugify(creator.user.username)}-${shortId()}`,
          theme: stringifyJson(theme),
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

  /** Build a portfolio tailored to one business, using the LLM to rank work. */
  generateForBusiness: protectedProcedure
    .input(z.object({ businessId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      const business = await ctx.db.businessProfile.findUnique({
        where: { id: input.businessId },
        include: { answers: true },
      });
      if (!business) throw new TRPCError({ code: "NOT_FOUND" });

      const items = await ctx.db.portfolioItem.findMany({
        where: { creatorId: creator.id },
        orderBy: { createdAt: "desc" },
      });
      const deals = await ctx.db.knownDeal.findMany();

      const businessSummary = parseJson(
        business.summary,
        businessSummarySchema,
        {},
      );

      let tailoring: z.infer<typeof tailoringSchema> = {};
      try {
        const prompt = `You are tailoring a UGC creator's portfolio for a specific business.
Business: ${business.name} (${business.category ?? "local business"}) in ${business.city ?? "unknown"}.
Business summary: ${businessSummary.summary ?? "n/a"}.
What the business wants: ${business.answers.map((a) => a.answer).join(" ")}.
Creator niche: ${parseStringArray(creator.niche).join(", ")}.
Creator work:
${items.map((item) => `- id=${item.id} title=${item.title ?? ""} tags=${item.tags} desc=${item.description ?? ""}`).join("\n")}

Pick the best template (classic|figma|editorial), a palette (cool_sky|sky_blue|royal_gold|rose_kiss|figma|editorial),
write a 2-3 sentence about-blurb that speaks to this business, and order the work item ids by relevance.
Respond with ONLY JSON: {"templateId":string,"palette":string,"about":string,"itemOrder":string[]}`;
        const text = await runAgentPrompt(prompt, 60_000);
        tailoring = extractJson(text, tailoringSchema) ?? {};
      } catch {
        // heuristic fallback below
      }

      const validIds = new Set(items.map((item) => item.id));
      const ordered =
        tailoring.itemOrder?.filter((id) => validIds.has(id)) ??
        items.map((item) => item.id);

      const templateId = normalizeTemplate(tailoring.templateId);
      const paletteKey = tailoring.palette ?? "cool_sky";
      const palette = paletteValues(paletteKey);

      const brands = deals
        .filter(
          (deal) =>
            deal.businessHandle.replace(/^@/, "").toLowerCase() ===
            (business.igHandle ?? business.name).replace(/^@/, "").toLowerCase(),
        )
        .map((deal) => deal.creatorHandle);

      const sections = buildSections({
        about:
          tailoring.about ??
          `Hi ${business.name}! I'm ${creator.name ?? creator.user.username}, a ${parseStringArray(creator.niche).join(" & ")} creator. Here's work that fits your brand.`,
        itemIds: ordered,
        followers: creator.followerCount,
        avgViews: creator.avgViews,
        totalVideos: creator.totalVideos,
        totalLikes: creator.totalLikes,
        brands,
        handle: creator.handleTiktok ?? creator.handleIg ?? creator.user.username,
      });

      const portfolio = await ctx.db.dynamicPortfolio.create({
        data: {
          creatorId: creator.id,
          businessId: business.id,
          title: `For ${business.name}`,
          templateId,
          slug: `${slugify(creator.user.username)}-${shortId()}`,
          theme: stringifyJson(palette),
          sections: stringifyJson(sections),
        },
      });

      return { id: portfolio.id, slug: portfolio.slug };
    }),
});
