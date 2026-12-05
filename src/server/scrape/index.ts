import { z } from "zod";

import { extractJson, scrapeResultSchema, type ScrapeResult } from "~/lib/json";
import { runAgentPrompt } from "~/server/opencode/client";
import type { FileScrapeInput, ScraperService } from "./types";

const JSON_ONLY =
  "Respond with ONLY a valid JSON object. No prose, no markdown, no code fences.";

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

function degraded(
  platform: string,
  handle: string,
  note: string,
): ScrapeResult {
  return { platform, handle, degraded: true, note };
}

async function scrapeWithPrompt(
  platform: "INSTAGRAM" | "TIKTOK",
  handle: string,
  prompt: string,
): Promise<ScrapeResult> {
  try {
    const text = await runAgentPrompt(prompt);
    const parsed = extractJson(text, scrapeResultSchema);
    if (parsed) {
      return { ...parsed, platform, handle, degraded: false };
    }
    return degraded(
      platform,
      handle,
      "Could not read a structured result from the page; enter details manually.",
    );
  } catch (error) {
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
  instagram(handle) {
    return scrapeWithPrompt("INSTAGRAM", handle, instagramPrompt(handle));
  },

  tiktok(handle) {
    return scrapeWithPrompt("TIKTOK", handle, tiktokPrompt(handle));
  },

  // Render the page headlessly and read the rendered text content + images
  // (not raw HTML), per the README.
  async website(url) {
    try {
      const { chromium } = await import("playwright-core");
      const executablePath =
        process.env.CHROME_PATH ?? "/bin/chromium-browser";
      const browser = await chromium.launch({
        executablePath,
        headless: true,
        args: ["--no-sandbox"],
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 900 },
        });
        await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
        const content = await page.evaluate(() => ({
          title: document.title,
          text: document.body?.innerText ?? "",
          images: Array.from(document.images)
            .map((image) => image.currentSrc || image.src)
            .filter(Boolean)
            .slice(0, 12),
        }));
        return {
          platform: "WEBSITE",
          handle: url,
          displayName: content.title || undefined,
          text: content.text.slice(0, 20_000),
          images: content.images,
          degraded: false,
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
  async file(input: FileScrapeInput) {
    const prompt =
      input.kind === "PDF"
        ? `Open this PDF using your browser/file tools: ${input.url}
Extract the text content, every link, and describe any images or charts in it.
Respond with ONLY JSON: {"text":string,"images":string[]}`
        : `Look at this image: ${input.url}
Extract any visible text (portfolio, brand, stats) and describe what it shows.
Respond with ONLY JSON: {"text":string,"images":string[]}`;

    try {
      const raw = await runAgentPrompt(prompt, 90_000);
      const parsed = extractJson(
        raw,
        z.object({ text: z.string().optional(), images: z.array(z.string()).optional() }),
      );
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
