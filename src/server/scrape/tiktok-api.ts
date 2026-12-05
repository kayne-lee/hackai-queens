import { z } from "zod";

import type { JobProgressStep, ScrapeResult } from "~/lib/json";
import { downloadCoverToUploads } from "./media";
import type { ScrapeOptions } from "./types";

/**
 * ScrapeCreators TikTok profile-videos client.
 *
 * This is the primary TikTok scraper: a deterministic API call instead of
 * driving a browser with an LLM. It returns the creator's latest videos
 * (`aweme_list`), each with caption, stats and a cover image. If no API key is
 * configured the scraper falls back to the browser agent (see `index.ts`).
 *
 * Docs: https://docs.scrapecreators.com  (GET /v3/tiktok/profile/videos)
 */

const API_URL = "https://api.scrapecreators.com/v3/tiktok/profile/videos";
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 2;
/** Cap the creator's catalog we import (each page costs 1 API credit). */
const MAX_POSTS = 100;
/** Hard safety cap on pages even if the API keeps saying has_more. */
const MAX_PAGES = 14;
/** Polite gap between page requests. */
const PAGE_DELAY_MS = 300;
/** Cap concurrent cover downloads so 100 videos don't flood the CDN. */
const COVER_CONCURRENCY = 6;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Run `fn` over items with a bounded number of concurrent workers. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      for (;;) {
        const index = next;
        next += 1;
        if (index >= items.length) break;
        results[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

const coverSchema = z
  .object({ url_list: z.array(z.string()).optional() })
  .partial();

// The API returns a huge aweme object. Validate only what we read; unknown
// fields are ignored, and every field is optional so one odd item can't tank
// the whole response.
const awemeSchema = z
  .object({
    aweme_id: z.string().optional(),
    desc: z.string().optional(),
    create_time: z.number().optional(),
    url: z.string().optional(),
    share_url: z.string().optional(),
    statistics: z
      .object({
        play_count: z.number().optional(),
        digg_count: z.number().optional(),
        comment_count: z.number().optional(),
        share_count: z.number().optional(),
        collect_count: z.number().optional(),
      })
      .partial()
      .optional(),
    video: z
      .object({
        cover: coverSchema.optional(),
        origin_cover: coverSchema.optional(),
        dynamic_cover: coverSchema.optional(),
        ai_dynamic_cover: coverSchema.optional(),
      })
      .partial()
      .optional(),
    author: z
      .object({
        unique_id: z.string().optional(),
        nickname: z.string().optional(),
        signature: z.string().optional(),
        follower_count: z.number().optional(),
        following_count: z.number().optional(),
        aweme_count: z.number().optional(),
        total_favorited: z.number().optional(),
        region: z.string().optional(),
      })
      .partial()
      .optional(),
  })
  .partial();

const responseSchema = z
  .object({
    success: z.boolean().optional(),
    status_msg: z.string().optional(),
    has_more: z.union([z.number(), z.boolean()]).optional(),
    max_cursor: z.union([z.number(), z.string()]).optional(),
    aweme_list: z.array(awemeSchema).optional(),
  })
  .partial();

type Aweme = z.infer<typeof awemeSchema>;

function report(
  options: ScrapeOptions | undefined,
  label: string,
  kind: JobProgressStep["kind"],
  progress?: { done: number; total: number },
): void {
  try {
    options?.onProgress?.({
      steps: [{ at: Date.now(), label, kind, ...progress }],
      updatedAt: Date.now(),
    });
  } catch {
    // Progress reporting must never break scraping.
  }
}

function degraded(
  handle: string,
  note: string,
  extra?: Partial<ScrapeResult>,
): ScrapeResult {
  return { ...extra, platform: "TIKTOK", handle, degraded: true, note };
}

/**
 * Pick a thumbnail that browsers can actually render. TikTok's `cover` /
 * `origin_cover` are often `.heic`; the dynamic covers are served as
 * webp/jpeg, so prefer those first.
 */
function thumbnailOf(aweme: Aweme): string | undefined {
  return (
    aweme.video?.dynamic_cover?.url_list?.[0] ??
    aweme.video?.ai_dynamic_cover?.url_list?.[0] ??
    aweme.video?.cover?.url_list?.[0] ??
    aweme.video?.origin_cover?.url_list?.[0]
  );
}

/** Pull `@handles` out of a caption. */
function taggedHandles(desc: string | undefined): string[] {
  if (!desc) return [];
  const matches = desc.match(/@[A-Za-z0-9_.]+/g) ?? [];
  return [...new Set(matches)];
}

function videoUrl(aweme: Aweme, fallbackHandle: string): string | undefined {
  const id = aweme.aweme_id;
  const author = aweme.author?.unique_id ?? fallbackHandle;
  if (id) return `https://www.tiktok.com/@${author}/video/${id}`;
  return aweme.url ?? aweme.share_url;
}

function toIso(seconds: number | undefined): string | undefined {
  if (typeof seconds !== "number" || !Number.isFinite(seconds))
    return undefined;
  return new Date(seconds * 1000).toISOString();
}

type PageResult =
  | { ok: true; data: z.infer<typeof responseSchema> }
  | { ok: false; message: string };

/** Fetch one page of the creator's profile feed (1 credit). */
async function fetchPage(
  handle: string,
  apiKey: string,
  cursor: string | undefined,
  attempt = 0,
): Promise<PageResult> {
  const url = new URL(API_URL);
  url.searchParams.set("handle", handle);
  url.searchParams.set("sort_by", "latest");
  url.searchParams.set("region", "US");
  if (cursor) url.searchParams.set("max_cursor", cursor);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { "x-api-key": apiKey, accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      // Retry transient rate-limit / server errors with backoff.
      if (
        (response.status === 429 || response.status >= 500) &&
        attempt < MAX_RETRIES
      ) {
        clearTimeout(timer);
        await sleep(1000 * 2 ** attempt);
        return fetchPage(handle, apiKey, cursor, attempt + 1);
      }
      const body = await response.text().catch(() => "");
      return {
        ok: false,
        message: `TikTok API returned ${response.status} ${response.statusText}${
          body ? `: ${body.slice(0, 200)}` : ""
        }.`,
      };
    }
    const json = (await response.json()) as unknown;
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          "Unexpected TikTok API response shape; enter details manually.",
      };
    }
    return { ok: true, data: parsed.data };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    if (attempt < MAX_RETRIES) {
      clearTimeout(timer);
      await sleep(800 * 2 ** attempt);
      return fetchPage(handle, apiKey, cursor, attempt + 1);
    }
    const message = isAbort
      ? `TikTok API timed out after ${REQUEST_TIMEOUT_MS}ms`
      : error instanceof Error
        ? error.message
        : "unknown error";
    return { ok: false, message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch a creator's latest TikTok videos via the ScrapeCreators API.
 * Always resolves to a `ScrapeResult` (degraded on any failure).
 */
export async function fetchTikTokProfileVideos(
  handle: string,
  apiKey: string,
  options?: ScrapeOptions,
): Promise<ScrapeResult> {
  const clean = handle.replace(/^@/, "").trim();
  const normalisedHandle = `@${clean}`;
  if (!clean) return degraded(normalisedHandle, "No TikTok handle provided.");

  report(options, `Calling the TikTok API · @${clean}`, "info");

  // Fast path for onboarding: one page, profile fields only, no covers. The
  // full video import runs as a separate background job.
  if (options?.bioOnly) {
    const result = await fetchPage(clean, apiKey, undefined);
    if (!result.ok) {
      return degraded(
        normalisedHandle,
        `${result.message} Enter details manually.`,
      );
    }
    const first = (result.data.aweme_list ?? [])[0];
    const author = first?.author;
    if (!author) {
      return degraded(
        normalisedHandle,
        "TikTok returned no profile for this handle. Check the handle, or try a different region.",
      );
    }
    report(options, `Read @${clean}'s profile`, "result");
    return {
      platform: "TIKTOK",
      handle: normalisedHandle,
      displayName: author.nickname,
      bio: author.signature,
      followerCount: author.follower_count,
      followingCount: author.following_count,
      totalVideos: author.aweme_count,
      totalLikes: author.total_favorited,
      posts: [],
      degraded: false,
    };
  }

  const maxPosts = Math.max(
    1,
    Math.min(options?.maxPosts ?? MAX_POSTS, MAX_POSTS),
  );

  // Paginate the profile feed up to MAX_POSTS. Each page costs 1 credit, so we
  // stop at MAX_PAGES, and pinned/duplicate items can repeat → dedupe by id.
  const collected: Aweme[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let hasMore = true;
  let page = 0;
  let partialNote: string | undefined;

  while (hasMore && collected.length < maxPosts && page < MAX_PAGES) {
    if (page > 0) {
      report(
        options,
        `Fetching more videos · ${collected.length} so far`,
        "info",
      );
      await sleep(PAGE_DELAY_MS);
    }

    const result = await fetchPage(clean, apiKey, cursor);
    if (!result.ok) {
      if (page === 0) {
        return degraded(
          normalisedHandle,
          `${result.message} Enter details manually.`,
        );
      }
      partialNote = `Fetched ${collected.length} video${
        collected.length === 1 ? "" : "s"
      } before the API stopped (${result.message})`;
      break;
    }

    const list = result.data.aweme_list ?? [];
    for (const aweme of list) {
      const key = aweme.aweme_id ?? aweme.url ?? aweme.share_url;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      collected.push(aweme);
      if (collected.length >= maxPosts) break;
    }

    const more = result.data.has_more;
    hasMore = more === true || more === 1;
    const nextCursor = result.data.max_cursor;
    cursor = nextCursor != null ? String(nextCursor) : undefined;
    page += 1;

    // No usable cursor left → cannot paginate further (avoid a tight loop).
    if (hasMore && (!cursor || cursor === "0")) break;
  }

  const withContent = collected
    .filter((aweme) => Boolean(aweme.aweme_id ?? aweme.url ?? aweme.share_url))
    .slice(0, maxPosts);

  if (!withContent.length) {
    return degraded(
      normalisedHandle,
      partialNote ??
        "TikTok returned no videos for this handle. Check the handle, or try a different region.",
    );
  }

  // Covers are served as HEIC from expiring CDN URLs. Download and convert
  // them into public/uploads so the portfolio thumbnails stay durable; fall
  // back to the remote URL only if a download fails. Bounded concurrency keeps
  // a 100-video import from flooding the CDN.
  const total = withContent.length;
  report(
    options,
    `Downloading ${total} cover image${total === 1 ? "" : "s"}`,
    "info",
    { done: 0, total },
  );
  let stored = 0;
  let processed = 0;
  const posts = await mapLimit(
    withContent,
    COVER_CONCURRENCY,
    async (aweme) => {
      const remote = thumbnailOf(aweme);
      const basename = aweme.aweme_id ? `tiktok-${aweme.aweme_id}` : undefined;
      const local =
        remote && basename
          ? await downloadCoverToUploads(remote, basename)
          : null;
      if (local) stored += 1;
      processed += 1;
      report(
        options,
        "Downloading covers into your portfolio",
        "info",
        { done: processed, total },
      );
      return {
        caption: aweme.desc,
        url: videoUrl(aweme, clean),
        thumbnail: local ?? remote,
        likes: aweme.statistics?.digg_count,
        views: aweme.statistics?.play_count,
        shares: aweme.statistics?.share_count,
        postedAt: toIso(aweme.create_time),
        taggedHandles: taggedHandles(aweme.desc),
      };
    },
  );

  if (stored) {
    report(
      options,
      `Saved ${stored} cover image${stored === 1 ? "" : "s"}`,
      "result",
      { done: total, total },
    );
  }

  const first = withContent[0];
  const followerCount = first?.author?.follower_count;
  const followingCount = first?.author?.following_count;
  const totalVideos = first?.author?.aweme_count;
  const totalLikes = first?.author?.total_favorited;
  const playCounts = withContent
    .map((aweme) => aweme.statistics?.play_count)
    .filter((value): value is number => typeof value === "number");
  const avgViews = playCounts.length
    ? Math.round(
        playCounts.reduce((sum, value) => sum + value, 0) / playCounts.length,
      )
    : undefined;

  report(
    options,
    `Imported ${posts.length} TikTok video${posts.length === 1 ? "" : "s"}`,
    "result",
  );

  return {
    platform: "TIKTOK",
    handle: normalisedHandle,
    displayName: first?.author?.nickname,
    bio: first?.author?.signature,
    followerCount,
    followingCount,
    totalVideos,
    totalLikes,
    avgViews,
    posts,
    degraded: Boolean(partialNote),
    note: partialNote,
  };
}
