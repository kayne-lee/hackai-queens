/**
 * Pure "which videos fit this business?" scoring, shared by the portfolio
 * picker (client) and the background pitch-portfolio builder (server). No React
 * or DB here, so it runs anywhere.
 */

export type RecommendItem = {
  id: string;
  type: string;
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  description: string | null;
  tags: string[];
  views?: number | null;
  likes?: number | null;
  shares?: number | null;
  postedAt?: string | Date | null;
  createdAt?: string | Date | null;
};

export type RecommendBusiness = {
  id: string;
  name: string;
  category?: string | null;
  city?: string | null;
  igHandle?: string | null;
};

function timeOf(item: RecommendItem): number {
  const value = item.postedAt ?? item.createdAt;
  if (!value) return 0;
  const time = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isNaN(time) ? 0 : time;
}

function popularity(item: RecommendItem): number {
  return (item.views ?? 0) + (item.likes ?? 0) * 2 + (item.shares ?? 0) * 3;
}

function words(text: string | null | undefined): string[] {
  return (text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3);
}

/** How strongly a video relates to a business (0 = no relation). */
export function businessMatchScore(
  item: RecommendItem,
  business: RecommendBusiness,
): number {
  const haystack =
    `${item.title ?? ""} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
  let score = 0;
  const fullName = business.name.trim().toLowerCase();
  if (fullName && haystack.includes(fullName)) score += 3;
  for (const token of [...words(business.name), ...words(business.igHandle)]) {
    if (haystack.includes(token)) score += 1;
  }
  return score;
}

/**
 * Recommended ids: business-matched videos first (strongest match wins), else
 * the most popular by views/likes/shares.
 */
export function recommendIds(
  items: RecommendItem[],
  businessId: string | null | undefined,
  businesses: RecommendBusiness[] | undefined,
  limit = 4,
): string[] {
  const videos = items.filter((item) => item.type === "VIDEO");
  const business = businesses?.find((candidate) => candidate.id === businessId);
  if (business) {
    const scored = videos
      .map((item) => ({
        id: item.id,
        score: businessMatchScore(item, business),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
    if (scored.length) return scored.slice(0, limit).map((entry) => entry.id);
  }
  return [...videos]
    .sort((a, b) => popularity(b) - popularity(a))
    .slice(0, limit)
    .map((item) => item.id);
}

/** Newest-first ordering (same rule the picker uses). */
export function sortNewestFirst<T extends RecommendItem>(items: T[]): T[] {
  return [...items].sort((a, b) => timeOf(b) - timeOf(a));
}
