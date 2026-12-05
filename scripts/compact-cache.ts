/**
 * Shrink the committed SQLite DB before pushing it: rewrites cached
 * ScrapeCreators responses down to the fields the app reads, drops expired
 * cache rows, then VACUUMs so the file actually gets smaller.
 *
 *   bun scripts/compact-cache.ts
 *
 * Stop `pnpm dev` first (VACUUM needs the database to itself), and restart it
 * afterwards.
 */
import { statSync } from "node:fs";
import path from "node:path";

import { pruneExpiredCache } from "../src/server/cache";
import { db } from "../src/server/db";
import { compactScrapeCache } from "../src/server/discovery/scrapecreators";

const file = path.join(process.cwd(), "prisma", "db.sqlite");
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

try {
  const sizeBefore = statSync(file).size;
  const pruned = await pruneExpiredCache();
  const { rows, before, after } = await compactScrapeCache();
  await db.$executeRawUnsafe("VACUUM");
  console.log(`Pruned ${pruned} expired cache rows.`);
  console.log(`Compacted ${rows} cached responses: ${mb(before)} → ${mb(after)}.`);
  console.log(`prisma/db.sqlite: ${mb(sizeBefore)} → ${mb(statSync(file).size)}`);
} catch (error) {
  console.error("Compaction failed:", error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
