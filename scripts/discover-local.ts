/**
 * Pre-scrape a city's local businesses and UGC evidence, then write a
 * committed snapshot (prisma/data/local-businesses.<city>.json) that the seed
 * loads, so every machine starts with recommendations ready.
 *
 *   pnpm discover:local                     # kingston-on, 60 checks
 *   pnpm discover:local kingston-on --limit 120 --force
 *   pnpm discover:local kingston-on --import    # load snapshot only (no network)
 *   pnpm discover:local kingston-on --only "Musiikki" --only "Pan Chancho Bakery"
 *   pnpm discover:local kingston-on --thumbs    # download missing video thumbnails (free)
 *   pnpm discover:local kingston-on --phones    # fill phone numbers from OSM (free)
 *
 * All third-party calls are cached in ScrapeCache, so re-runs are cheap.
 */
import { db } from "../src/server/db";
import {
  discoverCity,
  exportCitySnapshot,
  getCity,
  importCitySnapshot,
  refreshEvidenceThumbnails,
  refreshOsmPhones,
} from "../src/server/discovery";
import { lastCreditsRemaining } from "../src/server/discovery/scrapecreators";
import { closeOpenCodeHost } from "../src/server/opencode/client";

const args = process.argv.slice(2);
const cityKey = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--")) ?? "kingston-on";
const flag = (name: string) => args.includes(`--${name}`);
const limitIndex = args.indexOf("--limit");
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : undefined;
const only = args.flatMap((arg, index) => (arg === "--only" && args[index + 1] ? [args[index + 1]!] : []));

if (!getCity(cityKey)) {
  console.error(`Unknown city "${cityKey}". Add it to src/server/discovery/cities.ts.`);
  process.exit(1);
}

try {
  if (flag("thumbs")) {
    console.log(await refreshEvidenceThumbnails(cityKey));
    console.log(`Snapshot written to ${await exportCitySnapshot(cityKey)}`);
  } else if (flag("phones")) {
    console.log(`Filled ${await refreshOsmPhones(cityKey)} phone numbers from OSM.`);
    console.log(`Snapshot written to ${await exportCitySnapshot(cityKey)}`);
  } else if (flag("import")) {
    console.log(`Imported ${await importCitySnapshot(cityKey)} businesses from snapshot.`);
  } else {
    const started = Date.now();
    const result = await discoverCity(cityKey, {
      limit,
      force: flag("force"),
      only,
      onProgress: (update) => update.steps.forEach((step) => console.log(`  · ${step.label}`)),
    });
    console.log(JSON.stringify(result, null, 2), `\n${((Date.now() - started) / 1000).toFixed(0)}s`);
    console.log(`Snapshot written to ${await exportCitySnapshot(cityKey)}`);
    if (lastCreditsRemaining !== undefined) console.log(`ScrapeCreators credits remaining: ${lastCreditsRemaining}`);
  }
} catch (error) {
  console.error("Discovery failed:", error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
  // The embedded OpenCode host (creator classification) keeps the process alive.
  await Promise.race([closeOpenCodeHost(), new Promise((resolve) => setTimeout(resolve, 2_000))]);
  process.exit(process.exitCode ?? 0);
}
