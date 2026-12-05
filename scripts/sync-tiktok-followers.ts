/**
 * Import a creator's TikTok followers, report warm-intro matches, and write
 * the committed snapshot (prisma/data/tiktok-followers.<handle>.json) that the
 * seed loads, so other machines never re-scrape.
 *
 *   pnpm sync:followers naveini              # fetch + store + export snapshot
 *   pnpm sync:followers naveini --pages 20   # cap pages (50 followers / credit)
 *   pnpm sync:followers naveini --export     # export what's in the DB (no network)
 *   pnpm sync:followers --import             # load all snapshots (no network)
 *
 * Pages are cached 3 days, so a re-run within that window is free.
 */
import { db } from "../src/server/db";
import {
  exportFollowerSnapshot,
  importFollowerSnapshots,
  syncTikTokFollowers,
} from "../src/server/connections/tiktok-followers";

const args = process.argv.slice(2);
const username = args.find((arg, i) => !arg.startsWith("--") && args[i - 1] !== "--pages") ?? "naveini";
const pagesIdx = args.indexOf("--pages");
const maxPages = pagesIdx >= 0 ? Number(args[pagesIdx + 1]) : undefined;

try {
  if (args.includes("--import")) {
    for (const { handle, count } of await importFollowerSnapshots()) {
      console.log(`Loaded ${count.toLocaleString()} followers for @${handle}`);
    }
  } else {
    const user = await db.user.findUnique({ where: { username }, include: { creatorProfile: true } });
    if (!user?.creatorProfile) throw new Error(`No creator named "${username}"`);
    let total: number | undefined;
    if (!args.includes("--export")) {
      const result = await syncTikTokFollowers(user.creatorProfile.id, {
        maxPages,
        onProgress: (update) => update.steps.forEach((step) => console.log(`· ${step.label}`)),
      });
      total = result.total;
      console.log(JSON.stringify(result, null, 2));
    }
    const { file, count } = await exportFollowerSnapshot(user.creatorProfile.id, total);
    console.log(`Wrote ${count.toLocaleString()} followers to ${file}`);
  }
} finally {
  await db.$disconnect();
}
