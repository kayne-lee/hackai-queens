import { z } from "zod";

import { stringifyJson } from "~/lib/json";

type Db = typeof import("~/server/db").db;

/** A single video to import (matches the `importPortfolioItems` input item). */
export type ImportVideo = {
  url: string;
  thumbnailUrl?: string;
  title?: string;
  caption?: string;
  tags?: string[];
  views?: number;
  likes?: number;
  shares?: number;
  postedAt?: string;
};

/** Account-level stats from the same scrape, cached on the profile. */
export type ImportAccount = {
  followerCount?: number;
  followingCount?: number;
  avgViews?: number;
  totalVideos?: number;
  totalLikes?: number;
};

/** Shape stored on `Job.result` for an `IMPORT_TIKTOK_VIDEOS` job. */
export const importResultSchema = z.object({
  imported: z.number(),
  updated: z.number(),
  degraded: z.boolean().optional(),
  note: z.string().optional(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/** Parse an ISO date string from a scrape; invalid/empty → undefined. */
function toDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time);
}

/**
 * Import scraped TikTok videos into a creator's portfolio. Dedupes by URL so
 * re-running a scrape never creates duplicates; existing items get refreshed
 * stats + a durable local thumbnail; account totals are cached on the profile.
 *
 * Shared by the `creator.importPortfolioItems` mutation and the
 * `IMPORT_TIKTOK_VIDEOS` background job.
 */
export async function importTikTokVideos(
  db: Db,
  creatorId: string,
  items: ImportVideo[],
  account?: ImportAccount,
): Promise<{ imported: number; updated: number }> {
  const existing = await db.portfolioItem.findMany({
    where: { creatorId },
    select: { id: true, url: true, thumbnailUrl: true },
  });
  const byUrl = new Map(existing.map((item) => [item.url, item]));

  const creates = [];
  const updates = [];
  const touched = new Set<string>();

  for (const item of items.slice(0, 100)) {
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
          db.portfolioItem.update({ where: { id: current.id }, data }),
        );
      }
      continue;
    }

    const label = (item.title ?? item.caption ?? "").slice(0, 160);
    creates.push(
      db.portfolioItem.create({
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
    await db.$transaction([...creates, ...updates]);
  }

  // Cache the account-level statistics from the same scrape.
  if (
    account &&
    Object.values(account).some((value) => typeof value === "number")
  ) {
    await db.creatorProfile.update({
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
}
