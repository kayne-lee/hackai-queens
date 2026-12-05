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
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_POSTS = 10;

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
): void {
  try {
    options?.onProgress?.({
      steps: [{ at: Date.now(), label, kind }],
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
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return undefined;
  return new Date(seconds * 1000).toISOString();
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

  const url = new URL(API_URL);
  url.searchParams.set("handle", clean);
  url.searchParams.set("sort_by", "latest");
  url.searchParams.set("region", "US");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    report(options, `Calling the TikTok API · @${clean}`, "info");
    const response = await fetch(url, {
      headers: { "x-api-key": apiKey, accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return degraded(
        normalisedHandle,
        `TikTok API returned ${response.status} ${response.statusText}${
          body ? `: ${body.slice(0, 200)}` : ""
        }.`,
      );
    }

    const json = (await response.json()) as unknown;
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success) {
      return degraded(
        normalisedHandle,
        "Unexpected TikTok API response shape; enter details manually.",
      );
    }

    const list = parsed.data.aweme_list ?? [];
    if (!list.length) {
      return degraded(
        normalisedHandle,
        "TikTok returned no videos for this handle. Check the handle, or try a different region.",
      );
    }

    const withContent = list
      .filter((aweme) => Boolean(aweme.aweme_id ?? aweme.url ?? aweme.share_url))
      .slice(0, MAX_POSTS);

    // Covers are served as HEIC from expiring CDN URLs. Download and convert
    // them into public/uploads so the portfolio thumbnails stay durable; fall
    // back to the remote URL only if a download fails.
    if (withContent.length) {
      report(
        options,
        `Downloading ${withContent.length} cover image${
          withContent.length === 1 ? "" : "s"
        }`,
        "info",
      );
    }
    let stored = 0;
    const posts = await Promise.all(
      withContent.map(async (aweme) => {
        const remote = thumbnailOf(aweme);
        const basename = aweme.aweme_id ? `tiktok-${aweme.aweme_id}` : undefined;
        const local =
          remote && basename
            ? await downloadCoverToUploads(remote, basename)
            : null;
        if (local) stored += 1;
        return {
          caption: aweme.desc,
          url: videoUrl(aweme, clean),
          thumbnail: local ?? remote,
          likes: aweme.statistics?.digg_count,
          views: aweme.statistics?.play_count,
          postedAt: toIso(aweme.create_time),
          taggedHandles: taggedHandles(aweme.desc),
        };
      }),
    );

    if (stored) {
      report(
        options,
        `Saved ${stored} cover image${stored === 1 ? "" : "s"}`,
        "result",
      );
    }

    const first = withContent[0];
    const followerCount = first?.author?.follower_count;
    const playCounts = withContent
      .map((aweme) => aweme.statistics?.play_count)
      .filter((value): value is number => typeof value === "number");
    const avgViews = playCounts.length
      ? Math.round(playCounts.reduce((sum, value) => sum + value, 0) / playCounts.length)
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
      avgViews,
      posts,
      degraded: false,
    };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? `TikTok API timed out after ${REQUEST_TIMEOUT_MS}ms`
        : error instanceof Error
          ? error.message
          : "unknown error";
    return degraded(
      normalisedHandle,
      `TikTok API request failed (${message}); enter details manually.`,
    );
  } finally {
    clearTimeout(timer);
  }
}
