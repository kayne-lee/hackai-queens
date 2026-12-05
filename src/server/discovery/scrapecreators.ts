import { z } from "zod";

import { cached, DAY } from "~/server/cache";

/**
 * ScrapeCreators client for local-business UGC checks.
 *
 * Every call is:
 *  - cached in `ScrapeCache` (per-endpoint TTL; 404s are negative-cached), and
 *    also asks ScrapeCreators for its own `cache_max_age` where supported
 *    (their cache hits cost 0 credits);
 *  - throttled (max 3 in flight, ≥250ms between request starts);
 *  - retried on 429/5xx with exponential backoff (honours Retry-After).
 *
 * Docs: https://docs.scrapecreators.com
 */

const BASE_URL = "https://api.scrapecreators.com";
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_CONCURRENT = 3;
const MIN_INTERVAL_MS = 250;
const MAX_RETRIES = 3;

export function scrapeCreatorsKey(): string | undefined {
  const key = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!key) return undefined;
  return key;
}

/** `credits_remaining` from the most recent live (uncached) response. */
export let lastCreditsRemaining: number | undefined;

export class ScrapeCreatorsError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ScrapeCreatorsError";
  }
}

// ---------------------------------------------------------------------------
// Throttle
// ---------------------------------------------------------------------------

let active = 0;
let lastStart = 0;
const waiters: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  active += 1;
  const wait = lastStart + MIN_INTERVAL_MS - Date.now();
  lastStart = Math.max(Date.now(), lastStart + MIN_INTERVAL_MS);
  if (wait > 0) await sleep(wait);
}

function release(): void {
  active -= 1;
  waiters.shift()?.();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Core GET
// ---------------------------------------------------------------------------

type NotFound = { __notFound: true };
const isNotFound = (value: unknown): value is NotFound =>
  typeof value === "object" && value !== null && "__notFound" in value;

async function rawGet(path: string, params: Record<string, string>): Promise<unknown> {
  const apiKey = scrapeCreatorsKey();
  if (!apiKey) throw new ScrapeCreatorsError("SCRAPECREATORS_API_KEY is not set");

  const url = new URL(path, BASE_URL);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  for (let attempt = 0; ; attempt += 1) {
    await acquire();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "x-api-key": apiKey, accept: "application/json" },
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      release();
      if (attempt < MAX_RETRIES) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new ScrapeCreatorsError(
        `ScrapeCreators request failed: ${error instanceof Error ? error.message : "unknown"}`,
      );
    }
    clearTimeout(timer);
    release();

    if (response.status === 404) return { __notFound: true } satisfies NotFound;

    if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * 2 ** attempt;
      await sleep(Math.min(delay, 30_000));
      continue;
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new ScrapeCreatorsError(
        `ScrapeCreators ${path} → HTTP ${response.status}${body ? `: ${body.slice(0, 200)}` : ""}`,
        response.status,
      );
    }
    const json = (await response.json()) as unknown;
    const remaining = (json as { credits_remaining?: unknown } | null)?.credits_remaining;
    if (typeof remaining === "number") lastCreditsRemaining = remaining;
    return json;
  }
}

/**
 * Cached GET. Returns null for 404 / not-found (also cached).
 *
 * Only the fields `schema` reads are cached (Zod strips the rest). Raw
 * responses are huge (a TikTok keyword search is ~325 KB) and the SQLite DB
 * is committed so the team shares data; caching them whole made it 67 MB.
 */
async function scGet<T>(
  path: string,
  params: Record<string, string>,
  ttlMs: number,
  schema: z.ZodType<T>,
): Promise<unknown> {
  const key = scCacheKey(path, params);
  const value = await cached(key, ttlMs, async () => {
    const raw = await rawGet(path, params);
    return isNotFound(raw) ? raw : compactValue(raw, schema);
  });
  return isNotFound(value) ? null : value;
}

function scCacheKey(path: string, params: Record<string, string>): string {
  const sorted = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
  return `sc:${path}?${new URLSearchParams(sorted).toString()}`;
}

function compactValue<T>(raw: unknown, schema: z.ZodType<T>): unknown {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : raw;
}

// ---------------------------------------------------------------------------
// Endpoints (schemas validate only what we read)
// ---------------------------------------------------------------------------

const igNodeSchema = z
  .object({
    shortcode: z.string().optional(),
    thumbnail_src: z.string().optional(),
    display_url: z.string().optional(),
    taken_at_timestamp: z.number().optional(),
    edge_media_to_caption: z
      .object({
        edges: z.array(z.object({ node: z.object({ text: z.string().optional() }).partial() })).optional(),
      })
      .partial()
      .optional(),
    edge_media_to_tagged_user: z
      .object({
        edges: z
          .array(z.object({ node: z.object({ user: z.object({ username: z.string().optional() }).partial() }).partial() }))
          .optional(),
      })
      .partial()
      .optional(),
    coauthor_producers: z.array(z.object({ username: z.string().optional() }).partial()).optional(),
    owner: z.object({ username: z.string().optional() }).partial().optional(),
    is_paid_partnership: z.boolean().nullish(),
    is_ad: z.boolean().nullish(),
  })
  .partial();

const igProfileSchema = z
  .object({
    data: z
      .object({
        user: z
          .object({
            id: z.string().optional(),
            username: z.string().optional(),
            full_name: z.string().optional(),
            biography: z.string().optional(),
            external_url: z.string().nullish(),
            category_name: z.string().nullish(),
            is_business_account: z.boolean().optional(),
            edge_followed_by: z.object({ count: z.number().optional() }).partial().optional(),
            edge_owner_to_timeline_media: z
              .object({ edges: z.array(z.object({ node: igNodeSchema })).optional() })
              .partial()
              .optional(),
          })
          .partial(),
      })
      .partial(),
  })
  .partial();

export type IgPost = {
  url?: string;
  /** Author; differs from the profile on collab posts made by the other account. */
  owner?: string;
  paidPartnership: boolean;
  caption: string;
  thumbnail?: string;
  postedAt?: string;
  taggedUsers: string[];
  coauthors: string[];
};

export type IgProfile = {
  id?: string;
  username: string;
  fullName?: string;
  bio?: string;
  externalUrl?: string;
  category?: string;
  followers?: number;
  posts: IgPost[];
};

function toIso(seconds?: number): string | undefined {
  return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : undefined;
}

export async function instagramProfile(handle: string): Promise<IgProfile | null> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const raw = await scGet("/v1/instagram/profile", { handle: clean, trim: "true", cache_max_age: "7d" }, 7 * DAY, igProfileSchema);
  const user = igProfileSchema.safeParse(raw).data?.data?.user;
  if (!user?.username) return null;
  return {
    id: user.id,
    username: user.username.toLowerCase(),
    fullName: user.full_name,
    bio: user.biography,
    externalUrl: user.external_url ?? undefined,
    category: user.category_name ?? undefined,
    followers: user.edge_followed_by?.count,
    posts: (user.edge_owner_to_timeline_media?.edges ?? []).map(({ node }) => ({
      url: node.shortcode ? `https://www.instagram.com/p/${node.shortcode}/` : undefined,
      owner: node.owner?.username?.toLowerCase(),
      paidPartnership: Boolean(node.is_paid_partnership ?? node.is_ad),
      caption: node.edge_media_to_caption?.edges?.[0]?.node.text ?? "",
      thumbnail: node.thumbnail_src ?? node.display_url,
      postedAt: toIso(node.taken_at_timestamp),
      taggedUsers: (node.edge_media_to_tagged_user?.edges ?? [])
        .map((edge) => edge.node.user?.username?.toLowerCase())
        .filter((name): name is string => Boolean(name)),
      coauthors: (node.coauthor_producers ?? [])
        .map((coauthor) => coauthor.username?.toLowerCase())
        .filter((name): name is string => Boolean(name)),
    })),
  };
}

const awemeSchema = z
  .object({
    aweme_id: z.string().optional(),
    desc: z.string().optional(),
    create_time: z.number().optional(),
    is_paid_partnership: z.boolean().nullish(),
    is_ad: z.boolean().nullish(),
    statistics: z.object({ play_count: z.number().optional() }).partial().optional(),
    author: z.object({ unique_id: z.string().optional(), follower_count: z.number().optional() }).partial().optional(),
    video: z
      .object({
        cover: z.object({ url_list: z.array(z.string()).optional() }).partial().optional(),
        dynamic_cover: z.object({ url_list: z.array(z.string()).optional() }).partial().optional(),
      })
      .partial()
      .optional(),
  })
  .partial();

// Items are the aweme itself (verified 2026-12-05); older docs wrap it in
// `aweme_info`, so accept both. Both strip to the fields we read.
const tiktokSearchSchema = z
  .object({
    search_item_list: z.array(awemeSchema.extend({ aweme_info: awemeSchema.optional() })).optional(),
  })
  .partial();

export type TikTokVideo = {
  url?: string;
  caption: string;
  author: string;
  authorFollowers?: number;
  views?: number;
  postedAt?: string;
  thumbnail?: string;
  paidPartnership: boolean;
};

/** TikTok keyword search (videos). */
export async function tiktokKeywordSearch(query: string): Promise<TikTokVideo[]> {
  const raw = await scGet(
    "/v1/tiktok/search/keyword",
    { query, sort_by: "relevance", date_posted: "all-time", trim: "true" },
    3 * DAY,
    tiktokSearchSchema,
  );
  const items = tiktokSearchSchema.safeParse(raw).data?.search_item_list ?? [];
  const videos: TikTokVideo[] = [];
  for (const item of items) {
    const aweme = awemeSchema.safeParse(item.aweme_info ?? item).data;
    const author = aweme?.author?.unique_id?.toLowerCase();
    if (!aweme || !author) continue;
    videos.push({
      url: aweme.aweme_id ? `https://www.tiktok.com/@${author}/video/${aweme.aweme_id}` : undefined,
      caption: aweme.desc ?? "",
      author,
      authorFollowers: aweme.author?.follower_count,
      views: aweme.statistics?.play_count,
      postedAt: toIso(aweme.create_time),
      thumbnail: aweme.video?.dynamic_cover?.url_list?.[0] ?? aweme.video?.cover?.url_list?.[0],
      paidPartnership: Boolean(aweme.is_paid_partnership ?? aweme.is_ad),
    });
  }
  return videos;
}

const googleSchema = z
  .object({
    results: z
      .array(z.object({ url: z.string().optional(), title: z.string().optional(), description: z.string().optional() }).partial())
      .optional(),
  })
  .partial();

export type GoogleResult = { url: string; title?: string; description?: string };

export async function googleSearch(query: string): Promise<GoogleResult[]> {
  const raw = await scGet("/v1/google/search", { query, region: "CA" }, 14 * DAY, googleSchema);
  return (googleSchema.safeParse(raw).data?.results ?? [])
    .filter((result): result is GoogleResult => Boolean(result.url));
}

const tiktokProfileSchema = z
  .object({
    user: z
      .object({
        uniqueId: z.string().optional(),
        signature: z.string().optional(),
        bioLink: z.object({ link: z.string().optional() }).partial().nullish(),
      })
      .partial()
      .optional(),
  })
  .partial();

export type TikTokProfileBio = { handle: string; bio: string; link?: string };

/** TikTok profile bio + bio link (used to find a business's contact email). */
export async function tiktokProfileBio(handle: string): Promise<TikTokProfileBio | null> {
  const raw = await scGet("/v1/tiktok/profile", { handle }, 14 * DAY, tiktokProfileSchema);
  const user = tiktokProfileSchema.safeParse(raw).data?.user;
  if (!user) return null;
  return { handle: user.uniqueId ?? handle, bio: user.signature ?? "", link: user.bioLink?.link ?? undefined };
}

const tiktokFollowersSchema = z
  .object({
    followers: z
      .array(
        z
          .object({
            unique_id: z.string().optional(),
            nickname: z.string().optional(),
            follower_count: z.number().optional(),
            signature: z.string().optional(),
          })
          .partial(),
      )
      .optional(),
    total: z.number().optional(),
    min_time: z.union([z.number(), z.string()]).optional(),
  })
  .partial();

export type TikTokFollower = {
  handle: string;
  nickname?: string;
  followers?: number;
  bio?: string;
};

export type TikTokFollowersPage = {
  followers: TikTokFollower[];
  total?: number;
};

/**
 * A TikTok account's followers (newest first), paged 50 at a time via
 * `min_time`. Costs 1 credit per uncached page; pages are cached 3 days per
 * cursor, so a re-run walks the same cursors for free.
 *
 * Note: the sibling `/v1/tiktok/user/following` endpoint returns an empty list
 * for every account (verified 2026-12-05, still charges a credit), so
 * followers are the only social graph we can read.
 */
export async function tiktokFollowers(
  handle: string,
  options: { maxPages?: number; onPage?: (page: TikTokFollowersPage, fetched: number) => void } = {},
): Promise<TikTokFollowersPage> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const maxPages = options.maxPages ?? 200;
  const seen = new Set<string>();
  const all: TikTokFollower[] = [];
  let total: number | undefined;
  let cursor: string | undefined;

  for (let page = 0; page < maxPages; page += 1) {
    const params: Record<string, string> = { handle: clean, trim: "true" };
    if (cursor) params.min_time = cursor;
    const raw = await scGet("/v1/tiktok/user/followers", params, 3 * DAY, tiktokFollowersSchema);
    const parsed = tiktokFollowersSchema.safeParse(raw).data;
    if (!parsed) break;
    total ??= parsed.total;

    const batch: TikTokFollower[] = [];
    for (const user of parsed.followers ?? []) {
      const id = user.unique_id?.toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      batch.push({ handle: id, nickname: user.nickname, followers: user.follower_count, bio: user.signature });
    }
    all.push(...batch);
    options.onPage?.({ followers: batch, total }, all.length);

    const next = parsed.min_time === undefined ? undefined : String(parsed.min_time);
    // Stop on an empty page, a missing/stuck cursor, or once we have everyone.
    if (!batch.length || !next || next === cursor) break;
    if (total !== undefined && all.length >= total) break;
    cursor = next;
  }
  return { followers: all, total };
}

const tiktokFeedSchema = z
  .object({
    aweme_list: z
      .array(
        awemeSchema.extend({
          author: z
            .object({
              unique_id: z.string().optional(),
              nickname: z.string().optional(),
              signature: z.string().optional(),
              follower_count: z.number().optional(),
            })
            .partial()
            .optional(),
        }),
      )
      .optional(),
  })
  .partial();

export type TikTokProfileFeed = {
  handle: string;
  nickname?: string;
  bio?: string;
  followers?: number;
  videos: { url?: string; caption: string; postedAt?: string; views?: number; paidPartnership: boolean }[];
};

/**
 * A TikTok account's bio + latest ~10 videos in one call (the profile fields
 * ride along on each video's `author`). 1 credit, cached 7 days. Used to
 * research a follower before drafting a warm intro.
 */
export async function tiktokProfileFeed(handle: string): Promise<TikTokProfileFeed | null> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const raw = await scGet("/v3/tiktok/profile/videos", { handle: clean, trim: "true" }, 7 * DAY, tiktokFeedSchema);
  const list = tiktokFeedSchema.safeParse(raw).data?.aweme_list ?? [];
  const author = list.find((item) => item.author?.unique_id)?.author;
  if (!list.length && !author) return null;
  return {
    handle: author?.unique_id?.toLowerCase() ?? clean,
    nickname: author?.nickname,
    bio: author?.signature,
    followers: author?.follower_count,
    videos: list.map((item) => ({
      url: item.aweme_id ? `https://www.tiktok.com/@${clean}/video/${item.aweme_id}` : undefined,
      caption: item.desc ?? "",
      postedAt: toIso(item.create_time),
      views: item.statistics?.play_count,
      paidPartnership: Boolean(item.is_paid_partnership ?? item.is_ad),
    })),
  };
}

/**
 * Rewrite already-cached ScrapeCreators responses to just the fields we read
 * (see scGet). Run `bun scripts/compact-cache.ts` before committing the DB.
 */
export async function compactScrapeCache(): Promise<{ rows: number; before: number; after: number }> {
  const { db } = await import("~/server/db");
  const schemas: Array<[string, z.ZodType<unknown>]> = [
    ["sc:/v1/tiktok/search/keyword?", tiktokSearchSchema],
    ["sc:/v1/instagram/profile?", igProfileSchema],
    ["sc:/v1/google/search?", googleSchema],
    ["sc:/v1/tiktok/profile?", tiktokProfileSchema],
    ["sc:/v1/tiktok/user/followers?", tiktokFollowersSchema],
    ["sc:/v3/tiktok/profile/videos?", tiktokFeedSchema],
  ];
  let rows = 0;
  let before = 0;
  let after = 0;
  for (const [prefix, schema] of schemas) {
    const entries = await db.scrapeCache.findMany({ where: { key: { startsWith: prefix } } });
    for (const entry of entries) {
      let value: unknown;
      try {
        value = JSON.parse(entry.value);
      } catch {
        continue;
      }
      if (isNotFound(value)) continue;
      const next = JSON.stringify(compactValue(value, schema) ?? null);
      before += entry.value.length;
      after += next.length;
      if (next.length < entry.value.length) {
        await db.scrapeCache.update({ where: { key: entry.key }, data: { value: next } });
        rows += 1;
      }
    }
  }
  return { rows, before, after };
}
