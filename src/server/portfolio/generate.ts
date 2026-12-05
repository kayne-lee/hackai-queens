import {
  parseStringArray,
  stringifyJson,
  type PortfolioSection,
} from "~/lib/json";
import { paletteValues } from "~/lib/palettes";
import { db } from "~/server/db";

/**
 * Builds brand-tailored portfolios. Shared by the guided
 * `portfolio.create` mutation and the `GENERATE_PITCH_PORTFOLIO` background
 * job (a pitch auto-generates one and points its tracked link at it).
 *
 * Deterministic on purpose: no model or network, so a pitch's portfolio is
 * ready quickly and never "degrades". Creators edit the result in the
 * portfolio editor; regenerating updates the same row so the slug/link is
 * stable.
 */

const TEMPLATES = ["classic", "studio", "editorial"] as const;
type TemplateId = (typeof TEMPLATES)[number];

/** Accept the legacy "figma" id (maps to "studio"); fall back to classic. */
export function normalizeTemplate(value: string | undefined): TemplateId {
  if (value === "figma") return "studio";
  return TEMPLATES.includes(value as TemplateId)
    ? (value as TemplateId)
    : "classic";
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 40) || "creator"
  );
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 7);
}

/** Normalize a handle to "@name", or null when empty. */
function withAt(value: string | null | undefined): string | null {
  const clean = (value ?? "").replace(/^@/, "").trim();
  return clean ? `@${clean}` : null;
}

function compact(value: number | null | undefined): string {
  if (value == null) return "—";
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

export type PortfolioInclude = {
  about?: boolean;
  stats?: boolean;
  charts?: boolean;
  brands?: boolean;
  contact?: boolean;
};

export function buildTailoredSections(input: {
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
  ].filter((metric): metric is { label: string; value: string } =>
    Boolean(metric),
  );

  return [
    { id: "about", type: "about", title: "About", body: input.about },
    {
      id: "work",
      type: "videos",
      title: "Selected work",
      itemIds,
    },
    ...(metrics.length
      ? [
          {
            id: "stats",
            type: "stats" as const,
            title: "Reach",
            body: `${input.followers?.toLocaleString() ?? "—"} followers · ${
              input.avgViews?.toLocaleString() ?? "—"
            } avg views`,
            metrics,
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

export async function createTailoredPortfolio(input: {
  creatorId: string;
  title?: string;
  /** Off-platform brand to tailor the About copy for. */
  brandName?: string;
  /** Ordered selection of portfolio item ids (defaults to all). */
  itemIds?: string[];
  include?: PortfolioInclude;
  templateId?: string;
  palette?: string;
  font?: string;
  /** Regenerate in place: update this portfolio and keep its slug/link. */
  existingPortfolioId?: string;
}): Promise<{ id: string; slug: string }> {
  const creator = await db.creatorProfile.findUnique({
    where: { id: input.creatorId },
    include: { user: { select: { username: true, name: true } } },
  });
  if (!creator) throw new Error("Creator profile not found.");

  const allItems = await db.portfolioItem.findMany({
    where: { creatorId: creator.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const known = new Set(allItems.map((item) => item.id));
  const chosen = (input.itemIds ?? []).filter((id) => known.has(id));
  const itemIds = (
    chosen.length ? chosen : allItems.map((item) => item.id)
  ).slice(0, 100);

  const brandName = input.brandName?.trim();
  const niche = parseStringArray(creator.niche).join(" & ");
  const about = brandName
    ? `Hi ${brandName}! I'm ${
        creator.name ?? creator.user.username
      }${niche ? `, a ${niche} creator` : ""}. Here's work that fits your brand.`
    : (creator.bio ??
      `Hi, I'm ${creator.name ?? creator.user.username}. I make short-form UGC for local brands.`);

  let brands: string[] = [];
  if (input.include?.brands) {
    const handle = (creator.handleTiktok ?? creator.handleIg ?? "").replace(
      /^@/,
      "",
    );
    const deals = handle
      ? await db.knownDeal.findMany({
          where: { creatorHandle: { contains: handle } },
          select: { businessHandle: true },
        })
      : [];
    brands = [...new Set(deals.map((deal) => deal.businessHandle))].slice(0, 8);
  }

  const base = buildTailoredSections({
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
        const toggle = include[section.type as keyof PortfolioInclude];
        return toggle ?? true;
      })
    : base;

  const templateId = normalizeTemplate(input.templateId);
  const theme = {
    ...paletteValues(input.palette ?? "cool_sky"),
    ...(input.font ? { font: input.font } : {}),
  };

  // The portfolio's hero heading. Default to the creator's TikTok handle (their
  // public identity), not the display name — the brand tailoring lives in the
  // About copy, so the page still reads as *their* portfolio.
  const title =
    input.title ??
    withAt(creator.handleTiktok) ??
    withAt(creator.handleIg) ??
    creator.name ??
    creator.user.name ??
    creator.user.username;

  if (input.existingPortfolioId) {
    const existing = await db.dynamicPortfolio.findFirst({
      where: { id: input.existingPortfolioId, creatorId: creator.id },
      select: { id: true, slug: true },
    });
    if (existing) {
      await db.dynamicPortfolio.update({
        where: { id: existing.id },
        data: {
          title,
          templateId,
          theme: stringifyJson(theme),
          sections: stringifyJson(sections),
        },
      });
      return { id: existing.id, slug: existing.slug };
    }
  }

  const portfolio = await db.dynamicPortfolio.create({
    data: {
      creatorId: creator.id,
      title,
      templateId,
      slug: `${slugify(creator.user.username)}-${shortId()}`,
      theme: stringifyJson(theme),
      sections: stringifyJson(sections),
    },
  });

  return { id: portfolio.id, slug: portfolio.slug };
}
