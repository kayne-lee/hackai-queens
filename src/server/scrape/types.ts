import type { ScrapeResult } from "~/lib/json";

export type FileKind = "PDF" | "IMAGE";

export type FileScrapeInput = {
  url: string;
  kind: FileKind;
};

/**
 * Contract for every data source. Implementations live in `./index.ts`.
 *
 * Each method returns a normalized `ScrapeResult`. Implementations must degrade
 * gracefully (`degraded: true` + `note`) instead of throwing, so the demo keeps
 * working when a live scrape fails (login wall, bot check, missing browser).
 */
export interface ScraperService {
  instagram(handle: string): Promise<ScrapeResult>;
  tiktok(handle: string): Promise<ScrapeResult>;
  website(url: string): Promise<ScrapeResult>;
  file(input: FileScrapeInput): Promise<ScrapeResult>;
}
