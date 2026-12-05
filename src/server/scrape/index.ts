import { z } from "zod";

import {
  extractJson,
  scrapeResultSchema,
  type JobProgressStep,
  type ScrapeResult,
} from "~/lib/json";
import {
  AgentTimeoutError,
  runAgentPromptStream,
} from "~/server/opencode/client";
import { fetchTikTokProfileVideos } from "./tiktok-api";
import type { FileScrapeInput, ScrapeOptions, ScraperService } from "./types";

const JSON_ONLY =
  "Respond with ONLY a valid JSON object. No prose, no markdown, no code fences.";

// Social profiles make the agent drive a real browser and scroll to lazy-load
// videos, which regularly takes longer than the default 120s. Progress streams
// to the job/UI while it runs, so a longer budget is fine.
const SOCIAL_TIMEOUT_MS = 240_000;

const postSchema = z.object({
  caption: z.string().optional(),
  url: z.string().optional(),
  thumbnail: z.string().optional(),
  likes: z.number().optional(),
  views: z.number().optional(),
  postedAt: z.string().optional(),
  taggedHandles: z.array(z.string()).optional(),
});

const fileResultSchema = z.object({
  text: z.string().optional(),
  images: z.array(z.string()).optional(),
});

function cleanHandle(handle: string): string {
  return handle.replace(/^@/, "").trim();
}

function instagramPrompt(handle: string): string {
  const user = cleanHandle(handle);
  return `You are a social-media researcher with a browser tool connected to the local browser.
Open https://www.instagram.com/${user}/ and read the public profile.
Extract whatever is visible: display name, bio, follower count, average recent views, city,
and the 10 most recent videos, newest first (caption, permalink, likes, views, postedAt, tagged @handles).
For each post also include "thumbnail": the video cover image URL (og:image / poster), not the video file.
${JSON_ONLY}
Shape: {"platform":"INSTAGRAM","handle":"@${user}","displayName":string,"bio":string,"followerCount":number,"avgViews":number,"city":string,"posts":[{"caption":string,"url":string,"thumbnail":string,"likes":number,"views":number,"postedAt":string,"taggedHandles":string[]}]}`;
}

function tiktokPrompt(handle: string): string {
  const user = cleanHandle(handle);
  return `You are a social-media researcher with a browser tool connected to the local browser.
Open https://www.tiktok.com/@${user} and read the profile and the post descriptions.
Extract whatever is visible: display name, bio, follower count, average views, city,
and the 10 most recent videos, newest first (description text, url, likes, views, postedAt, tagged @handles).
For each post also include "thumbnail": the video cover image URL (poster), not the video file.
${JSON_ONLY}
Shape: {"platform":"TIKTOK","handle":"@${user}","displayName":string,"bio":string,"followerCount":number,"avgViews":number,"city":string,"posts":[{"caption":string,"url":string,"thumbnail":string,"likes":number,"views":number,"postedAt":string,"taggedHandles":string[]}]}`;
}

/** Emit one synthetic progress step; never let a progress error break scraping. */
function emit(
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
    // progress reporting is best-effort
  }
}

function degraded(
  platform: string,
  handle: string,
  note: string,
  extra?: Partial<ScrapeResult>,
): ScrapeResult {
  return { ...extra, platform, handle, degraded: true, note };
}

/**
 * Best-effort recovery of a social profile from an incomplete agent response.
 * Handles: full JSON, mostly-complete JSON objects, and individual post objects.
 */
function parseSocialResult(
  text: string,
  platform: "INSTAGRAM" | "TIKTOK",
  handle: string,
): ScrapeResult | null {
  const full = extractJson(text, scrapeResultSchema);
  if (full) return { ...full, platform, handle, degraded: false };

  const loose = parsePartialObject(text, scrapeResultSchema.partial());
  const recoveredPosts = recoverPosts(text);
  const recoveredFields = recoverProfileFields(text);
  const posts = loose?.posts?.length ? loose.posts : recoveredPosts;

  if (loose || posts.length || Object.keys(recoveredFields).length) {
    return {
      ...recoveredFields,
      ...loose,
      platform,
      handle,
      posts,
      degraded: true,
      note: `Recovered a partial ${platform.toLowerCase()} profile. Review the fields and fill any gaps.`,
    };
  }

  return null;
}

/** Recover scalar profile fields even when the JSON is cut off inside `posts`. */
function recoverProfileFields(text: string): Partial<ScrapeResult> {
  const fields: Partial<ScrapeResult> = {};
  for (const key of ["displayName", "bio", "city"] as const) {
    const value = recoverJsonValue(text, key);
    if (typeof value === "string" && value.trim()) fields[key] = value.trim();
  }
  for (const key of ["followerCount", "avgViews"] as const) {
    const value = recoverJsonValue(text, key);
    if (typeof value === "number") fields[key] = value;
  }
  return fields;
}

/** Pull a single scalar JSON value (`"key": value`) out of truncated text. */
function recoverJsonValue(text: string, key: string): unknown {
  const pattern = new RegExp(
    `"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|-?\\d+(?:\\.\\d+)?)`,
  );
  const match = pattern.exec(text);
  if (!match?.[1]) return undefined;
  try {
    return JSON.parse(match[1]) as unknown;
  } catch {
    return undefined;
  }
}

/** Parse a truncated JSON object by retrying at earlier `}` boundaries. */
function parsePartialObject<T>(text: string, schema: z.ZodType<T>): T | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  const slice = text.slice(start);

  const candidates = [slice];
  const boundaries: number[] = [];
  for (let i = slice.length - 1; i >= 0 && boundaries.length < 40; i--) {
    if (slice[i] === "}") boundaries.push(i + 1);
  }
  for (const end of boundaries) candidates.push(slice.slice(0, end));

  for (const candidate of candidates) {
    try {
      const result = schema.safeParse(JSON.parse(candidate) as unknown);
      if (result.success) return result.data;
    } catch {
      // try the next boundary
    }
  }
  return null;
}

/** Pull any complete post objects out of a truncated response. */
function recoverPosts(text: string): z.infer<typeof postSchema>[] {
  const matches =
    text.match(/\{[^{}]*(?:"caption"|"thumbnail"|"taggedHandles")[^{}]*\}/g) ??
    [];
  const posts: z.infer<typeof postSchema>[] = [];
  for (const match of matches) {
    try {
      const result = postSchema.safeParse(JSON.parse(match) as unknown);
      if (result.success) posts.push(result.data);
    } catch {
      // skip malformed fragment
    }
  }
  return posts.slice(0, 12);
}

async function scrapeWithPrompt(
  platform: "INSTAGRAM" | "TIKTOK",
  handle: string,
  prompt: string,
  options?: ScrapeOptions,
): Promise<ScrapeResult> {
  emit(
    options,
    `Opening ${platform === "INSTAGRAM" ? "Instagram" : "TikTok"} · @${cleanHandle(handle)}`,
    "info",
  );
  try {
    const text = await runAgentPromptStream(prompt, {
      onProgress: options?.onProgress,
      timeoutMs: SOCIAL_TIMEOUT_MS,
    });
    const parsed = parseSocialResult(text, platform, handle);
    if (parsed) return parsed;
    return degraded(
      platform,
      handle,
      "Could not read a structured result from the page; enter details manually.",
    );
  } catch (error) {
    const partial =
      error instanceof AgentTimeoutError && error.partialText
        ? parseSocialResult(error.partialText, platform, handle)
        : null;
    if (partial) {
      return {
        ...partial,
        degraded: true,
        note: "The live scrape timed out before finishing, so this is a partial result. Review and edit the fields.",
      };
    }
    return degraded(
      platform,
      handle,
      `Live ${platform.toLowerCase()} scrape unavailable (${
        error instanceof Error ? error.message : "unknown error"
      }); enter details manually.`,
    );
  }
}

export const scraperService: ScraperService = {
  instagram(handle, options) {
    return scrapeWithPrompt(
      "INSTAGRAM",
      handle,
      instagramPrompt(handle),
      options,
    );
  },

  tiktok(handle, options) {
    // Prefer the deterministic ScrapeCreators API when configured. It returns
    // the same fields the UI needs and never fights a browser/login wall.
    const apiKey = process.env.SCRAPECREATORS_API_KEY;
    if (apiKey) {
      return fetchTikTokProfileVideos(handle, apiKey, options);
    }
    // Fallback: drive the local browser with the agent.
    return scrapeWithPrompt("TIKTOK", handle, tiktokPrompt(handle), options);
  },

  // Render the page headlessly and read the rendered text content + images
  // (not raw HTML), per the README.
  async website(url, options) {
    try {
      emit(options, "Launching the browser", "info");
      const { chromium } = await import("playwright-core");
      const executablePath = process.env.CHROME_PATH ?? "/bin/chromium-browser";
      const browser = await chromium.launch({
        executablePath,
        headless: true,
        args: ["--no-sandbox"],
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 900 },
        });

        emit(options, "Loading the page", "info");
        let navigationError: unknown;
        try {
          await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
        } catch (error) {
          // A timeout still leaves a partially rendered page — read it anyway.
          navigationError = error;
        }

        emit(options, "Reading text and images", "info");
        const content = await page.evaluate(() => ({
          title: document.title,
          text: document.body?.innerText ?? "",
          images: Array.from(document.images)
            .map((image) => image.currentSrc || image.src)
            .filter(Boolean)
            .slice(0, 12),
        }));

        const hasContent =
          Boolean(content.title.trim()) ||
          Boolean(content.text.trim()) ||
          content.images.length > 0;
        if (!hasContent) {
          return degraded(
            "WEBSITE",
            url,
            "The page rendered empty; add details manually.",
          );
        }

        emit(
          options,
          `Captured ${content.images.length} image${
            content.images.length === 1 ? "" : "s"
          }`,
          "result",
        );

        return {
          platform: "WEBSITE",
          handle: url,
          displayName: content.title || undefined,
          text: content.text.slice(0, 20_000),
          images: content.images,
          degraded: Boolean(navigationError),
          note: navigationError
            ? `The page did not finish loading (${
                navigationError instanceof Error
                  ? navigationError.message
                  : "unknown error"
              }); captured what had rendered.`
            : undefined,
        };
      } finally {
        await browser.close();
      }
    } catch (error) {
      return degraded(
        "WEBSITE",
        url,
        `Website render failed (${
          error instanceof Error ? error.message : "unknown error"
        }); add details manually.`,
      );
    }
  },

  // PDF / image: ask the agent to read links, pictures and text (README).
  async file(input: FileScrapeInput, options) {
    const prompt =
      input.kind === "PDF"
        ? `Open this PDF using your browser/file tools: ${input.url}
Extract the text content, every link, and describe any images or charts in it.
Respond with ONLY JSON: {"text":string,"images":string[]}`
        : `Look at this image: ${input.url}
Extract any visible text (portfolio, brand, stats) and describe what it shows.
Respond with ONLY JSON: {"text":string,"images":string[]}`;

    emit(options, "Reading the uploaded file", "info");

    try {
      const raw = await runAgentPromptStream(prompt, {
        timeoutMs: 90_000,
        onProgress: options?.onProgress,
      });
      const parsed = extractJson(raw, fileResultSchema);
      if (parsed) {
        return {
          platform: input.kind,
          handle: input.url,
          text: parsed.text,
          images: parsed.images ?? [input.url],
          degraded: false,
        };
      }
      return degraded(
        input.kind,
        input.url,
        "Could not read the file; add details manually.",
      );
    } catch (error) {
      const partialText =
        error instanceof AgentTimeoutError ? error.partialText : "";
      const recoveredText = partialText
        ? recoverJsonValue(partialText, "text")
        : undefined;
      const partial: z.infer<typeof fileResultSchema> | null = partialText
        ? (parsePartialObject(partialText, fileResultSchema.partial()) ??
          (typeof recoveredText === "string" ? { text: recoveredText } : null))
        : null;
      if (partial?.text || partial?.images?.length) {
        return degraded(
          input.kind,
          input.url,
          "The file read timed out; keeping the partial text found so far.",
          {
            text: partial.text,
            images: partial.images ?? [input.url],
          },
        );
      }
      return degraded(
        input.kind,
        input.url,
        `File parse failed (${
          error instanceof Error ? error.message : "unknown error"
        }); add details manually.`,
      );
    }
  },
};
