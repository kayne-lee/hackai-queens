import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import {
  parseStringArray,
  parseUgcEvidence,
  stringifyJson,
  type JobProgressStep,
} from "~/lib/json";
import { DAY, pruneExpiredCache } from "~/server/cache";
import { db } from "~/server/db";
import type { ProgressHandler } from "~/server/opencode/client";
import { getCity, resolveCity, type DiscoveryCity } from "./cities";
import { CATEGORY_PRIORITY, fetchOsmBusinesses } from "./osm";
import { scrapeCreatorsKey } from "./scrapecreators";
import { checkBusinessUgc } from "./ugc";

export { DISCOVERY_CITIES, getCity, resolveCity } from "./cities";

/** A business checked within this window is not re-checked (saves credits). */
export const RECHECK_AFTER_MS = 14 * DAY;
const DEFAULT_CHECK_LIMIT = 60;
const DEFAULT_CONCURRENCY = 3;
const ACTIVE_DEAL_DAYS = 180;

export type DiscoverCityOptions = {
  /** Max businesses to UGC-check this run (most promising first). */
  limit?: number;
  /** Re-check businesses even if checked recently. */
  force?: boolean;
  concurrency?: number;
  /** Check only these business names (ignores limit and freshness). */
  only?: string[];
  onProgress?: ProgressHandler;
};

export type DiscoverCityResult = {
  cityKey: string;
  discovered: number;
  checked: number;
  skippedFresh: number;
  confirmed: number;
  likely: number;
  creditsUsedEstimate: number;
  note?: string;
};

function emit(onProgress: ProgressHandler | undefined, label: string, kind: JobProgressStep["kind"] = "info") {
  try {
    onProgress?.({ steps: [{ at: Date.now(), label, kind }], updatedAt: Date.now() });
  } catch {
    // progress is best-effort
  }
}

/** Run `fn` over `items` with bounded concurrency. */
async function pool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>) {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++]!;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/** Mirror a business's UGC evidence into `KnownDeal` so warm intros see it. */
export async function syncKnownDeals(businessId: string): Promise<number> {
  const business = await db.localBusiness.findUnique({ where: { id: businessId } });
  if (!business) return 0;
  const evidence = parseUgcEvidence(business.ugcEvidence).filter((item) => item.url && item.weight >= 1);
  const businessHandle = business.igHandle
    ? `@${business.igHandle}`
    : business.tiktokHandle
      ? `@${business.tiktokHandle}`
      : business.name;

  let count = 0;
  for (const item of evidence) {
    const posted = item.postedAt ? Date.parse(item.postedAt) : NaN;
    const stage = Number.isNaN(posted) || Date.now() - posted < ACTIVE_DEAL_DAYS * DAY ? "ACTIVE" : "PAST";
    try {
      await db.knownDeal.upsert({
        where: {
          businessHandle_creatorHandle_platform_postUrl: {
            businessHandle,
            creatorHandle: `@${item.creatorHandle}`,
            platform: item.platform,
            postUrl: item.url!,
          },
        },
        update: { caption: item.caption, stage },
        create: {
          businessHandle,
          creatorHandle: `@${item.creatorHandle}`,
          platform: item.platform,
          postUrl: item.url,
          caption: item.caption,
          stage,
          seenAt: Number.isNaN(posted) ? new Date() : new Date(posted),
        },
      });
      count += 1;
    } catch {
      // a single bad row must not stop the sync
    }
  }
  return count;
}

/**
 * Discover local businesses in a city (OpenStreetMap) and check the most
 * promising ones for UGC-creator evidence (ScrapeCreators). Idempotent and
 * cached: re-running only re-checks businesses older than RECHECK_AFTER_MS.
 * Never throws for a single business failure.
 */
export async function discoverCity(cityKey: string, options: DiscoverCityOptions = {}): Promise<DiscoverCityResult> {
  const city = getCity(cityKey);
  if (!city) throw new Error(`Unsupported discovery city "${cityKey}"`);
  const { onProgress } = options;
  const limit = options.limit ?? DEFAULT_CHECK_LIMIT;

  await pruneExpiredCache();

  emit(onProgress, `Finding local businesses in ${city.name}, ${city.region}`);
  const candidates = await fetchOsmBusinesses(city);
  for (const candidate of candidates) {
    await db.localBusiness.upsert({
      where: { cityKey_nameKey: { cityKey: city.key, nameKey: candidate.nameKey } },
      update: {
        // Don't clobber handles found by a previous UGC check.
        category: candidate.category,
        rawCategory: candidate.rawCategory,
        address: candidate.address,
        lat: candidate.lat,
        lng: candidate.lng,
        sourceId: candidate.sourceId,
        ...(candidate.websiteUrl ? { websiteUrl: candidate.websiteUrl } : {}),
        ...(candidate.igHandle ? { igHandle: candidate.igHandle } : {}),
        ...(candidate.tiktokHandle ? { tiktokHandle: candidate.tiktokHandle } : {}),
      },
      create: {
        cityKey: city.key,
        nameKey: candidate.nameKey,
        name: candidate.name,
        category: candidate.category,
        rawCategory: candidate.rawCategory,
        address: candidate.address,
        lat: candidate.lat,
        lng: candidate.lng,
        websiteUrl: candidate.websiteUrl,
        igHandle: candidate.igHandle,
        tiktokHandle: candidate.tiktokHandle,
        source: "OSM",
        sourceId: candidate.sourceId,
      },
    });
  }
  // Drop rows that fell out of focus (non-food categories, newly denylisted
  // chains) so they're never recommended.
  await db.localBusiness.deleteMany({
    where: {
      cityKey: city.key,
      nameKey: { notIn: candidates.map((candidate) => candidate.nameKey) },
    },
  });
  emit(onProgress, `Found ${candidates.length} independent local businesses`, "result");

  const base: DiscoverCityResult = {
    cityKey: city.key,
    discovered: candidates.length,
    checked: 0,
    skippedFresh: 0,
    confirmed: 0,
    likely: 0,
    creditsUsedEstimate: 0,
  };

  if (!scrapeCreatorsKey()) {
    const note = "SCRAPECREATORS_API_KEY not set; businesses saved but not UGC-checked.";
    emit(onProgress, note, "result");
    return { ...base, note };
  }

  const all = await db.localBusiness.findMany({ where: { cityKey: city.key } });
  const freshCutoff = Date.now() - RECHECK_AFTER_MS;
  const isFresh = (checkedAt: Date | null) => checkedAt !== null && checkedAt.getTime() > freshCutoff;
  const only = options.only?.length ? new Set(options.only.map((name) => name.toLowerCase().trim())) : null;
  const due = all.filter((business) =>
    only ? only.has(business.name.toLowerCase()) : options.force || !isFresh(business.checkedAt),
  );
  base.skippedFresh = all.length - due.length;

  // Most promising first: UGC-heavy categories, then businesses with a
  // website/handle (more established), hairdressers last.
  const rank = (business: (typeof all)[number]) =>
    CATEGORY_PRIORITY.indexOf(business.category ?? "food") * 10 +
    (business.igHandle ? 0 : business.websiteUrl ? 2 : 5) +
    (business.rawCategory === "shop=hairdresser" ? 50 : 0);
  const queue = due.sort((a, b) => rank(a) - rank(b)).slice(0, only ? undefined : limit);

  emit(onProgress, `Checking ${queue.length} businesses for UGC creators`);
  let done = 0;
  await pool(queue, options.concurrency ?? DEFAULT_CONCURRENCY, async (business) => {
    try {
      const result = await checkBusinessUgc(business, city);
      base.creditsUsedEstimate += result.creditsUsedEstimate;
      await db.localBusiness.update({
        where: { id: business.id },
        data: {
          ugcStatus: result.status,
          ugcScore: result.score,
          ugcEvidence: stringifyJson(result.evidence),
          ugcCreators: stringifyJson(result.creators),
          ugcNote: result.note,
          igHandle: result.igHandle ?? business.igHandle,
          tiktokHandle: result.tiktokHandle ?? business.tiktokHandle,
          igFollowers: result.igFollowers ?? business.igFollowers,
          checkedAt: new Date(),
        },
      });
      await syncKnownDeals(business.id);
      if (result.status === "CONFIRMED") base.confirmed += 1;
      if (result.status === "LIKELY") base.likely += 1;
      if (result.status === "CONFIRMED" || result.status === "LIKELY") {
        emit(onProgress, `${business.name}: ${result.note}`, "result");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await db.localBusiness
        .update({
          where: { id: business.id },
          data: { ugcStatus: "ERROR", ugcNote: message.slice(0, 300) },
        })
        .catch(() => undefined);
      emit(onProgress, `${business.name}: check failed (${message.slice(0, 80)})`);
    } finally {
      done += 1;
      base.checked = done;
      if (done % 5 === 0 || done === queue.length) {
        emit(onProgress, `Checked ${done}/${queue.length} businesses`);
      }
    }
  });

  emit(
    onProgress,
    `${base.confirmed} confirmed + ${base.likely} likely UGC businesses in ${city.name}`,
    "result",
  );
  return base;
}

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

/**
 * Called when a creator sets their city. If we support the city and have no
 * fresh UGC-checked businesses (and no discovery already queued), enqueue one.
 */
export async function maybeEnqueueCityDiscovery(cityText: string | null | undefined): Promise<string | null> {
  const city = resolveCity(cityText);
  if (!city) return null;

  const fresh = await db.localBusiness.count({
    where: { cityKey: city.key, checkedAt: { gt: new Date(Date.now() - RECHECK_AFTER_MS) } },
  });
  if (fresh > 0) return null;

  const pending = await db.job.findFirst({
    where: {
      type: "DISCOVER_LOCAL_BUSINESSES",
      status: { in: ["PENDING", "RUNNING"] },
      payload: { contains: `"${city.key}"` },
    },
  });
  if (pending) return pending.id;

  const job = await db.job.create({
    data: { type: "DISCOVER_LOCAL_BUSINESSES", payload: stringifyJson({ cityKey: city.key }) },
  });
  return job.id;
}

// ---------------------------------------------------------------------------
// Recommendations
// ---------------------------------------------------------------------------

/** Creator niche words → business categories they fit. */
const NICHE_CATEGORIES: Record<string, string[]> = {
  food: ["cafe", "food", "drinks"],
  foodie: ["cafe", "food", "drinks"],
  coffee: ["cafe"],
  cafe: ["cafe"],
  restaurant: ["food"],
  drinks: ["drinks"],
  nightlife: ["drinks", "food"],
  fashion: ["fashion"],
  style: ["fashion", "beauty"],
  outfit: ["fashion"],
  beauty: ["beauty"],
  makeup: ["beauty"],
  skincare: ["beauty"],
  hair: ["beauty"],
  fitness: ["fitness"],
  gym: ["fitness"],
  wellness: ["fitness", "beauty"],
  health: ["fitness"],
  lifestyle: ["lifestyle", "cafe", "fashion"],
  student: ["cafe", "food", "lifestyle"],
  local: ["cafe", "food", "lifestyle"],
};

function nicheCategories(niche: string[]): Set<string> {
  const categories = new Set<string>();
  for (const tag of niche) {
    for (const word of tag.toLowerCase().split(/[^a-z]+/)) {
      for (const category of NICHE_CATEGORIES[word] ?? []) categories.add(category);
    }
  }
  return categories;
}

export type LocalRecommendation = {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  websiteUrl: string | null;
  igHandle: string | null;
  tiktokHandle: string | null;
  igFollowers: number | null;
  ugcStatus: string;
  ugcScore: number;
  note: string | null;
  nicheFit: boolean;
  creators: string[];
  /** Creator's mutuals who already made content for this business. */
  mutuals: string[];
  evidence: ReturnType<typeof parseUgcEvidence>;
};

export async function recommendLocalBusinesses(creatorId: string, take = 12) {
  const creator = await db.creatorProfile.findUnique({
    where: { id: creatorId },
    include: { connections: { select: { otherHandle: true } } },
  });
  const city = resolveCity(creator?.city);
  if (!creator || !city) {
    return { city: null, supported: false as const, recommendations: [], stats: null, discovery: null };
  }

  const [businesses, onPlatform, total, checked, discovery] = await Promise.all([
    db.localBusiness.findMany({
      where: { cityKey: city.key, ugcStatus: { in: ["CONFIRMED", "LIKELY"] } },
      orderBy: { ugcScore: "desc" },
      take: 200,
    }),
    db.businessProfile.findMany({ select: { igHandle: true, name: true } }),
    db.localBusiness.count({ where: { cityKey: city.key } }),
    db.localBusiness.count({ where: { cityKey: city.key, checkedAt: { not: null } } }),
    db.job.findFirst({
      where: { type: "DISCOVER_LOCAL_BUSINESSES", payload: { contains: `"${city.key}"` } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true, finishedAt: true },
    }),
  ]);

  // Businesses already on the platform are matched elsewhere; skip them here.
  const clean = (value: string | null | undefined) => (value ?? "").toLowerCase().replace(/^@/, "").trim();
  const platformHandles = new Set(onPlatform.map((business) => clean(business.igHandle)).filter(Boolean));
  const platformNames = new Set(onPlatform.map((business) => business.name.toLowerCase().trim()));

  const fits = nicheCategories(parseStringArray(creator.niche));
  const mine = new Set(creator.connections.map((connection) => clean(connection.otherHandle)));

  const recommendations: LocalRecommendation[] = businesses
    .filter(
      (business) =>
        !platformHandles.has(clean(business.igHandle)) && !platformNames.has(business.name.toLowerCase().trim()),
    )
    .map((business) => {
      const creators = parseStringArray(business.ugcCreators);
      const evidence = parseUgcEvidence(business.ugcEvidence);
      return {
        id: business.id,
        name: business.name,
        category: business.category,
        address: business.address,
        websiteUrl: business.websiteUrl,
        igHandle: business.igHandle,
        tiktokHandle: business.tiktokHandle,
        igFollowers: business.igFollowers,
        ugcStatus: business.ugcStatus,
        ugcScore: business.ugcScore,
        note: business.ugcNote,
        nicheFit: business.category ? fits.has(business.category) : false,
        creators: creators.slice(0, 6),
        mutuals: creators.filter((handle) => mine.has(clean(handle))),
        evidence: evidence.slice(0, 3),
      };
    })
    .sort((a, b) => {
      const score = (r: LocalRecommendation) =>
        r.ugcScore + (r.nicheFit ? 0.25 : 0) + (r.mutuals.length ? 0.5 : 0) + (r.ugcStatus === "CONFIRMED" ? 0.1 : 0);
      return score(b) - score(a);
    })
    .slice(0, take);

  return {
    city: { key: city.key, name: city.name, region: city.region },
    supported: true as const,
    recommendations,
    stats: { total, checked, recommended: businesses.length },
    discovery,
  };
}

// ---------------------------------------------------------------------------
// Snapshot (commit discovered data so every machine starts pre-loaded)
// ---------------------------------------------------------------------------

const SNAPSHOT_DIR = path.join(process.cwd(), "prisma", "data");
const snapshotPath = (cityKey: string) => path.join(SNAPSHOT_DIR, `local-businesses.${cityKey}.json`);

const SNAPSHOT_FIELDS = [
  "cityKey", "nameKey", "name", "category", "rawCategory", "address", "lat", "lng",
  "websiteUrl", "igHandle", "tiktokHandle", "igFollowers", "source", "sourceId",
  "ugcStatus", "ugcScore", "ugcEvidence", "ugcCreators", "ugcNote", "checkedAt",
] as const;

export async function exportCitySnapshot(cityKey: string): Promise<string> {
  const rows = await db.localBusiness.findMany({ where: { cityKey }, orderBy: [{ ugcScore: "desc" }, { name: "asc" }] });
  const data = rows.map((row) => Object.fromEntries(SNAPSHOT_FIELDS.map((field) => [field, row[field]])));
  await mkdir(SNAPSHOT_DIR, { recursive: true });
  const file = snapshotPath(cityKey);
  await writeFile(file, `${JSON.stringify({ cityKey, exportedAt: new Date().toISOString(), businesses: data }, null, 2)}\n`);
  return file;
}

const snapshotRowSchema = z.object({
  cityKey: z.string(),
  nameKey: z.string(),
  name: z.string(),
  checkedAt: z.string().nullable().optional(),
}).passthrough();

/** Load a committed snapshot (no network, no credits). Returns rows imported. */
export async function importCitySnapshot(cityKey: string): Promise<number> {
  let raw: string;
  try {
    raw = await readFile(snapshotPath(cityKey), "utf8");
  } catch {
    return 0;
  }
  const parsed = z.object({ businesses: z.array(snapshotRowSchema) }).safeParse(JSON.parse(raw));
  if (!parsed.success) return 0;

  let count = 0;
  for (const row of parsed.data.businesses) {
    const data = Object.fromEntries(
      SNAPSHOT_FIELDS.filter((field) => field in row).map((field) => [field, (row as Record<string, unknown>)[field]]),
    ) as Record<string, unknown>;
    if (typeof data.checkedAt === "string") data.checkedAt = new Date(data.checkedAt);
    const business = await db.localBusiness.upsert({
      where: { cityKey_nameKey: { cityKey: row.cityKey, nameKey: row.nameKey } },
      update: data,
      create: data as Parameters<typeof db.localBusiness.create>[0]["data"],
    });
    await syncKnownDeals(business.id);
    count += 1;
  }
  return count;
}

export type { DiscoveryCity };
