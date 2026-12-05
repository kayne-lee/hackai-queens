/**
 * Committed snapshots of scraped demo creators (currently @naveini), so
 * `pnpm db:seed` never has to hit TikTok.
 *
 * - Data: `prisma/data/tiktok-creator.<handle>.json` (a `ScrapeResult`).
 * - Covers: `public/seed/tiktok/<file>` (committed; `public/uploads` is not).
 *
 * Refresh with `bun scripts/creator-snapshot.ts <handle>` (live scrape) or
 * `--from-db` (export what's already in prisma/db.sqlite, no API credits).
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { scrapeResultSchema, type ScrapeResult } from "../src/lib/json";

const DATA_DIR = path.join(process.cwd(), "prisma", "data");
const PUBLIC_DIR = path.join(process.cwd(), "public");
const COVER_DIR = "seed/tiktok";

function snapshotFile(handle: string): string {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  return path.join(DATA_DIR, `tiktok-creator.${clean}.json`);
}

/** The committed snapshot, or null if it's missing or invalid. */
export async function loadCreatorSnapshot(
  handle: string,
): Promise<ScrapeResult | null> {
  let raw: string;
  try {
    raw = await readFile(snapshotFile(handle), "utf8");
  } catch {
    return null;
  }
  try {
    const parsed = scrapeResultSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Write a snapshot. Local `/uploads/...` covers are copied into the committed
 * `public/seed/tiktok/` folder and re-pointed there; remote URLs are kept.
 * Refuses degraded/empty results so a failed scrape never replaces good data.
 */
export async function saveCreatorSnapshot(result: ScrapeResult): Promise<string> {
  if (result.degraded || !result.posts?.length) {
    throw new Error(
      `Refusing to snapshot a degraded or empty result (${result.note ?? "no posts"}).`,
    );
  }

  await mkdir(path.join(PUBLIC_DIR, COVER_DIR), { recursive: true });
  const posts = [];
  for (const post of result.posts) {
    let thumbnail = post.thumbnail;
    if (thumbnail?.startsWith("/uploads/")) {
      const name = path.basename(thumbnail);
      try {
        await copyFile(
          path.join(PUBLIC_DIR, thumbnail),
          path.join(PUBLIC_DIR, COVER_DIR, name),
        );
        thumbnail = `/${COVER_DIR}/${name}`;
      } catch {
        console.warn(`  cover missing, keeping ${thumbnail}`);
      }
    }
    posts.push({ ...post, thumbnail });
  }

  const snapshot: ScrapeResult = {
    ...result,
    posts,
    degraded: undefined,
    note: undefined,
  };
  const file = snapshotFile(result.handle);
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`);
  return file;
}
