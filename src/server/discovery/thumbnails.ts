import type { UgcEvidence } from "~/lib/json";
import { downloadCoverToUploads } from "~/server/scrape/media";

/**
 * Durable thumbnails for UGC evidence videos.
 *
 * TikTok/IG CDN cover URLs expire within days, and TikTok oEmbed no longer
 * returns thumbnails, so covers must be downloaded while the ScrapeCreators
 * URL is fresh (at check time). We store small images only, never the video
 * files: playback uses the platform's embedded player.
 *
 * Storage: `public/ugc/` (committed, so the snapshot's thumbnails work on
 * every machine). Swap this one function for S3/R2 when the volume grows.
 */
const UGC_THUMB_DIR = "ugc";
const MAX_THUMB_PX = 480;

function evidenceKey(item: UgcEvidence): string | null {
  const tiktokId = item.url ? /\/video\/(\d+)/.exec(item.url)?.[1] : undefined;
  if (tiktokId) return `tiktok-${tiktokId}`;
  const igCode = item.url ? /instagram\.com\/(?:p|reel)\/([A-Za-z0-9_-]+)/.exec(item.url)?.[1] : undefined;
  if (igCode) return `ig-${igCode}`;
  return null;
}

/** Download remote thumbnails to local storage; keeps the remote URL on failure. */
export async function storeEvidenceThumbnails(evidence: UgcEvidence[]): Promise<UgcEvidence[]> {
  return Promise.all(
    evidence.map(async (item) => {
      if (!item.thumbnail || item.thumbnail.startsWith("/")) return item;
      const key = evidenceKey(item);
      if (!key) return item;
      const local = await downloadCoverToUploads(item.thumbnail, key, UGC_THUMB_DIR, MAX_THUMB_PX);
      return local ? { ...item, thumbnail: local } : item;
    }),
  );
}
