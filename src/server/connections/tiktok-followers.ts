import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { db } from "~/server/db";
import {
  lastCreditsRemaining,
  scrapeCreatorsKey,
  tiktokFollowers,
} from "~/server/discovery/scrapecreators";
import type { ProgressHandler } from "~/server/opencode/client";

/**
 * Warm intros from a creator's TikTok followers.
 *
 * TikTok's following list isn't readable (see `tiktokFollowers`), so we import
 * who follows the creator and intersect it with creators we already know made
 * content for a brand (`KnownDeal`, filled by local business discovery). A
 * follower who posted for a brand is a warm path to that brand.
 *
 * Every follower is stored (not just current matches) so brands discovered
 * later match without re-fetching. Rows are `followsYou: true`; manual/mutual
 * rows keep their `isMutual` flag.
 */

const CHUNK = 500;

export type FollowerSyncResult = {
  handle: string;
  fetched: number;
  total?: number;
  added: number;
  matched: number;
  matchedHandles: string[];
  creditsRemaining?: number;
};

const clean = (handle: string) => handle.replace(/^@/, "").trim().toLowerCase();

function emit(onProgress: ProgressHandler | undefined, label: string, kind: "info" | "result" = "info") {
  try {
    onProgress?.({ steps: [{ at: Date.now(), label, kind }], updatedAt: Date.now() });
  } catch {
    // progress is best-effort
  }
}

export async function syncTikTokFollowers(
  creatorId: string,
  options: { maxPages?: number; onProgress?: ProgressHandler } = {},
): Promise<FollowerSyncResult> {
  const { onProgress } = options;
  const creator = await db.creatorProfile.findUnique({ where: { id: creatorId } });
  if (!creator) throw new Error("Creator profile not found");
  if (!creator.handleTiktok) throw new Error("Add your TikTok handle first");
  if (!scrapeCreatorsKey()) throw new Error("SCRAPECREATORS_API_KEY is not set");
  const handle = clean(creator.handleTiktok);

  emit(onProgress, `Reading @${handle}'s TikTok followers`);
  let lastReported = 0;
  const { followers, total } = await tiktokFollowers(handle, {
    maxPages: options.maxPages,
    onPage: ({ total }, fetched) => {
      if (fetched - lastReported < 500) return;
      lastReported = fetched;
      emit(onProgress, `Fetched ${fetched.toLocaleString()}${total ? ` of ${total.toLocaleString()}` : ""} followers`);
    },
  });
  emit(onProgress, `Fetched ${followers.length.toLocaleString()} followers`);

  const added = await storeFollowers(creatorId, followers);

  const matchedHandles = await followerDealHandles(creatorId);
  emit(
    onProgress,
    matchedHandles.length
      ? `${matchedHandles.length} of your followers made content for a brand`
      : "None of your followers have posted for a brand we know yet",
    "result",
  );

  return {
    handle,
    fetched: followers.length,
    total,
    added,
    matched: matchedHandles.length,
    matchedHandles,
    creditsRemaining: lastCreditsRemaining,
  };
}

/** Followers of this creator who appear as the creator on a known brand deal. */
export async function followerDealHandles(creatorId: string): Promise<string[]> {
  const [followers, deals] = await Promise.all([
    db.connection.findMany({ where: { creatorId, followsYou: true }, select: { otherHandle: true } }),
    db.knownDeal.findMany({ select: { creatorHandle: true }, distinct: ["creatorHandle"] }),
  ]);
  const dealHandles = new Set(deals.map((deal) => clean(deal.creatorHandle)));
  return [...new Set(followers.map((f) => clean(f.otherHandle)))].filter((h) => dealHandles.has(h));
}

type FollowerRow = { handle: string; nickname?: string };

/**
 * Upsert followers as `followsYou` connections. SQLite has no createMany
 * `skipDuplicates`, so existing rows are split out by hand. Returns how many
 * rows were created.
 */
async function storeFollowers(creatorId: string, followers: FollowerRow[]): Promise<number> {
  const existing = await db.connection.findMany({
    where: { creatorId, platform: "TIKTOK" },
    select: { id: true, otherHandle: true },
  });
  const existingByHandle = new Map(existing.map((row) => [clean(row.otherHandle), row.id]));
  const toCreate = followers.filter((f) => !existingByHandle.has(clean(f.handle)));
  const toUpdate = followers
    .map((f) => existingByHandle.get(clean(f.handle)))
    .filter((id): id is string => Boolean(id));

  for (let i = 0; i < toCreate.length; i += CHUNK) {
    await db.connection.createMany({
      data: toCreate.slice(i, i + CHUNK).map((f) => ({
        creatorId,
        platform: "TIKTOK",
        otherHandle: clean(f.handle),
        displayName: f.nickname?.trim() || null,
        isMutual: false,
        followsYou: true,
      })),
    });
  }
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    await db.connection.updateMany({
      where: { id: { in: toUpdate.slice(i, i + CHUNK) } },
      data: { followsYou: true },
    });
  }
  return toCreate.length;
}

// ---------------------------------------------------------------------------
// Committed snapshots (prisma/data/tiktok-followers.<handle>.json)
// ---------------------------------------------------------------------------
//
// Like the city snapshots: `pnpm sync:followers` writes one per creator and
// the seed loads it, so nobody re-scrapes (or spends credits) per machine.
// Keyed by TikTok handle, so it attaches to whichever creator has that handle.

const DATA_DIR = path.join(process.cwd(), "prisma", "data");
const PREFIX = "tiktok-followers.";

const snapshotSchema = z.object({
  handle: z.string(),
  exportedAt: z.string(),
  total: z.number().nullish(),
  followers: z.array(z.object({ handle: z.string(), nickname: z.string().optional() })),
});

export function followerSnapshotPath(handle: string): string {
  return path.join(DATA_DIR, `${PREFIX}${clean(handle)}.json`);
}

/** Write the creator's stored followers to their snapshot file. */
export async function exportFollowerSnapshot(
  creatorId: string,
  total?: number,
): Promise<{ file: string; count: number }> {
  const creator = await db.creatorProfile.findUnique({ where: { id: creatorId } });
  if (!creator?.handleTiktok) throw new Error("Creator has no TikTok handle");
  const rows = await db.connection.findMany({
    where: { creatorId, followsYou: true },
    select: { otherHandle: true, displayName: true },
    orderBy: { otherHandle: "asc" },
  });
  const snapshot: z.infer<typeof snapshotSchema> = {
    handle: clean(creator.handleTiktok),
    exportedAt: new Date().toISOString(),
    total: total ?? null,
    followers: rows.map((row) => ({
      handle: clean(row.otherHandle),
      ...(row.displayName ? { nickname: row.displayName } : {}),
    })),
  };
  const file = followerSnapshotPath(creator.handleTiktok);
  await mkdir(DATA_DIR, { recursive: true });
  // One follower per line keeps git diffs readable on re-sync.
  const body = [
    "{",
    `  "handle": ${JSON.stringify(snapshot.handle)},`,
    `  "exportedAt": ${JSON.stringify(snapshot.exportedAt)},`,
    `  "total": ${JSON.stringify(snapshot.total)},`,
    `  "followers": [`,
    snapshot.followers.map((f) => `    ${JSON.stringify(f)}`).join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
  await writeFile(file, body);
  return { file, count: rows.length };
}

/**
 * Load every committed follower snapshot onto the creator with that TikTok
 * handle (no network). Snapshots for creators that don't exist are skipped.
 */
export async function importFollowerSnapshots(): Promise<{ handle: string; count: number }[]> {
  let files: string[];
  try {
    files = (await readdir(DATA_DIR)).filter((f) => f.startsWith(PREFIX) && f.endsWith(".json"));
  } catch {
    return [];
  }
  const loaded: { handle: string; count: number }[] = [];
  for (const file of files) {
    const parsed = snapshotSchema.safeParse(JSON.parse(await readFile(path.join(DATA_DIR, file), "utf8")));
    if (!parsed.success) continue;
    const { handle, followers } = parsed.data;
    const creator = await db.creatorProfile.findFirst({
      where: { handleTiktok: { in: [handle, `@${handle}`] } },
    });
    if (!creator) continue;
    await storeFollowers(creator.id, followers);
    loaded.push({ handle, count: followers.length });
  }
  return loaded;
}
