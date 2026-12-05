import type { ScrapeResult } from "~/lib/json";
import type { ProgressHandler } from "~/server/opencode/client";

export type FileKind = "PDF" | "IMAGE";

export type FileScrapeInput = {
  url: string;
  kind: FileKind;
};

/** Optional live-progress hook; scraping still works when omitted. */
export type ScrapeOptions = {
  onProgress?: ProgressHandler;
  /** Cap the number of profile videos to fetch (default/max 100). */
  maxPosts?: number;
  /**
   * Fetch only the first profile page (bio + account stats) and skip building
   * posts / downloading covers. Used to seed the plan chat quickly during
   * onboarding while the full 100-video import runs in the background.
   */
  bioOnly?: boolean;
};

/**
 * Contract for every data source. Implementations live in `./index.ts`.
 *
 * Each method returns a normalized `ScrapeResult`. Implementations must degrade
 * gracefully (`degraded: true` + `note`) instead of throwing, so the demo keeps
 * working when a live scrape fails (login wall, bot check, missing browser).
 */
export interface ScraperService {
  instagram(handle: string, options?: ScrapeOptions): Promise<ScrapeResult>;
  tiktok(handle: string, options?: ScrapeOptions): Promise<ScrapeResult>;
  website(url: string, options?: ScrapeOptions): Promise<ScrapeResult>;
  file(input: FileScrapeInput, options?: ScrapeOptions): Promise<ScrapeResult>;
}
