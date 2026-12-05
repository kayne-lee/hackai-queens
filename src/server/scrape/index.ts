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
and up to 8 recent posts (caption, permalink, likes, views, tagged @handles).
${JSON_ONLY}
Shape: {"platform":"INSTAGRAM","handle":"@${user}","displayName":string,"bio":string,"followerCount":number,"avgViews":number,"city":string,"posts":[{"caption":string,"url":string,"likes":number,"views":number,"taggedHandles":string[]}]}`;
}

function tiktokPrompt(handle: string): string {
  const user = cleanHandle(handle);
  return `You are a social-media researcher with a browser tool connected to the local browser.
Open https://www.tiktok.com/@${user} and read the profile and the post descriptions.
Extract whatever is visible: display name, bio, follower count, average views, city,
and up to 8 recent posts (description text, url, likes, views, tagged @handles).
${JSON_ONLY}
Shape: {"platform":"TIKTOK","handle":"@${user}","displayName":string,"bio":string,"followerCount":number,"avgViews":number,"city":string,"posts":[{"caption":string,"url":string,"likes":number,"views":number,"taggedHandles":string[]}]}`;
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

  // Implemented in the scraper slice with Playwright (headless, rendered text +
  // images). Degrades until then so onboarding still works.
  async website(url) {
    return degraded(
      "WEBSITE",
      url,
      "Website rendering (Playwright) is not wired up yet; add details manually.",
    );
  },

  // Implemented in the scraper slice (PDF text/links/images + vision).
  async file(input: FileScrapeInput) {
    return degraded(
      input.kind,
      input.url,
      "File parsing is not wired up yet; add details manually.",
    );
  },
};
