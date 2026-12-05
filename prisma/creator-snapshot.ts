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
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { scrapeResultSchema, type ScrapeResult } from "../src/lib/json";

const DATA_DIR = path.join(process.cwd(), "prisma", "data");
const PUBLIC_DIR = path.join(process.cwd(), "public");
const COVER_DIR = "seed/tiktok";
const COVER_DIR_ABS = path.join(PUBLIC_DIR, COVER_DIR);
const COVER_ZIP = path.join(DATA_DIR, "seed-tiktok.zip");
const COVER_RE = /\.(webp|jpe?g|png)$/i;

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

/** True if the cover folder already holds extracted images. */
async function hasCovers(): Promise<boolean> {
  try {
    return (await readdir(COVER_DIR_ABS)).some((name) => COVER_RE.test(name));
  } catch {
    return false;
  }
}

/**
 * Extract the committed cover archive (`prisma/data/seed-tiktok.zip`) into
 * `public/seed/tiktok/` when the folder is empty, so a fresh clone has its seed
 * covers after `pnpm db:seed`. Idempotent: skips once the folder is populated.
 */
export async function ensureSeedCovers(): Promise<void> {
  if (await hasCovers()) return;
  try {
    await readFile(COVER_ZIP);
  } catch {
    console.warn(
      `  no seed cover archive at ${path.relative(process.cwd(), COVER_ZIP)}; skipping`,
    );
    return;
  }
  await mkdir(COVER_DIR_ABS, { recursive: true });
  try {
    execFileSync("unzip", ["-o", "-q", COVER_ZIP, "-d", COVER_DIR_ABS], {
      stdio: "inherit",
    });
    console.log(`  Extracted seed covers into public/${COVER_DIR}`);
  } catch (error) {
    console.warn(
      `  could not extract seed covers: ${
        error instanceof Error ? error.message : error
      }`,
    );
  }
}

/** Rebuild `prisma/data/seed-tiktok.zip` from the cover folder after a refresh. */
export async function zipSeedCovers(): Promise<void> {
  let entries: string[];
  try {
    entries = (await readdir(COVER_DIR_ABS)).filter((name) => COVER_RE.test(name));
  } catch {
    return;
  }
  if (!entries.length) return;
  await mkdir(DATA_DIR, { recursive: true });
  // -j: flat archive (no path prefixes), -FS: keep the archive in sync with
  // the file list so removed covers don't linger.
  execFileSync("zip", ["-j", "-q", "-FS", COVER_ZIP, ...entries], {
    cwd: COVER_DIR_ABS,
    stdio: "inherit",
  });
}

/**
 * Write a snapshot. Local `/uploads/...` covers are copied into
 * `public/seed/tiktok/` (gitignored; shipped as `seed-tiktok.zip`) and
 * re-pointed there; remote URLs are kept. Refuses degraded/empty results so a
 * failed scrape never replaces good data.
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
  // Keep the committed cover archive in step with the folder.
  await zipSeedCovers();
  return file;
}
