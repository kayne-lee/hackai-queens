/**
 * Refresh a scraped demo creator's committed snapshot (used by `pnpm db:seed`).
 *
 *   bun scripts/creator-snapshot.ts [handle]            # live TikTok scrape (API credits)
 *   bun scripts/creator-snapshot.ts [handle] --from-db  # export from prisma/db.sqlite
 *
 * Writes prisma/data/tiktok-creator.<handle>.json and copies covers into
 * public/seed/tiktok/. Commit both. A degraded scrape is never written.
 */
import { PrismaClient } from "../generated/prisma";
import type { ScrapeResult } from "../src/lib/json";
import { saveCreatorSnapshot } from "../prisma/creator-snapshot";

const args = process.argv.slice(2);
const fromDb = args.includes("--from-db");
const handle = (args.find((arg) => !arg.startsWith("--")) ?? "naveini")
  .replace(/^@/, "")
  .toLowerCase();

async function fromDatabase(): Promise<ScrapeResult> {
  const db = new PrismaClient();
  try {
    const profile = await db.creatorProfile.findFirst({
      where: { handleTiktok: { in: [handle, `@${handle}`] } },
      include: { portfolioItems: { where: { type: "VIDEO" } } },
    });
    if (!profile) throw new Error(`No creator with TikTok @${handle} in the DB.`);
    const items = [...profile.portfolioItems].sort(
      (a, b) => (b.postedAt?.getTime() ?? 0) - (a.postedAt?.getTime() ?? 0),
    );
    return {
      platform: "TIKTOK",
      handle: `@${handle}`,
      displayName: profile.name ?? undefined,
      bio: profile.bio ?? undefined,
      followerCount: profile.followerCount ?? undefined,
      followingCount: profile.followingCount ?? undefined,
      totalVideos: profile.totalVideos ?? undefined,
      totalLikes: profile.totalLikes ?? undefined,
      avgViews: profile.avgViews ?? undefined,
      city: profile.city ?? undefined,
      posts: items.map((item) => {
        const caption = item.description ?? item.title ?? undefined;
        return {
          caption,
          url: item.url,
          thumbnail: item.thumbnailUrl ?? undefined,
          views: item.views ?? undefined,
          likes: item.likes ?? undefined,
          shares: item.shares ?? undefined,
          postedAt: item.postedAt?.toISOString(),
          taggedHandles: [...new Set(caption?.match(/@[A-Za-z0-9_.]+/g) ?? [])],
        };
      }),
    };
  } finally {
    await db.$disconnect();
  }
}

async function live(): Promise<ScrapeResult> {
  const { scraperService } = await import("../src/server/scrape");
  return scraperService.tiktok(handle, {
    maxPosts: 10,
    onProgress: (update) => {
      for (const step of update.steps) console.log(`  · ${step.label}`);
    },
  });
}

let exitCode = 0;
try {
  const result = fromDb ? await fromDatabase() : await live();
  const file = await saveCreatorSnapshot(result);
  console.log(
    `Wrote ${file}: ${result.followerCount ?? "?"} followers, ${result.posts?.length ?? 0} videos.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  if (!fromDb) {
    const { closeOpenCodeHost } = await import("../src/server/opencode/client");
    await Promise.race([
      closeOpenCodeHost().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
  }
  process.exit(exitCode);
}
