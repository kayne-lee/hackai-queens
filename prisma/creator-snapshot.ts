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

/** Cover filenames inside the archive, or null when the archive is missing. */
function archiveCoverNames(): string[] | null {
  try {
    return execFileSync("unzip", ["-Z1", COVER_ZIP], { encoding: "utf8" })
      .split("\n")
      .map((name) => name.trim())
      .filter((name) => COVER_RE.test(name));
  } catch {
    return null;
  }
}

/**
 * Ensure every cover in the committed archive (`prisma/data/seed-tiktok.zip`)
 * exists in `public/seed/tiktok/`, extracting any that are missing. This
 * self-heals a partially deleted folder (not just a fresh clone), so no post
 * ends up with a broken thumbnail after `pnpm db:seed`. Idempotent: it's a
 * no-op once all archived covers are present.
 */
export async function ensureSeedCovers(): Promise<void> {
  const entries = archiveCoverNames();
  if (!entries) {
    console.warn(
      `  no seed cover archive at ${path.relative(process.cwd(), COVER_ZIP)}; skipping`,
    );
    return;
  }
  let present: Set<string>;
  try {
    present = new Set(
      (await readdir(COVER_DIR_ABS)).filter((name) => COVER_RE.test(name)),
    );
  } catch {
    present = new Set();
  }
  if (entries.every((name) => present.has(name))) return;
  await mkdir(COVER_DIR_ABS, { recursive: true });
  try {
    execFileSync("unzip", ["-o", "-q", COVER_ZIP, "-d", COVER_DIR_ABS], {
      stdio: "inherit",
    });
    console.log(
      `  Extracted seed covers into public/${COVER_DIR} (${entries.length} files)`,
    );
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
