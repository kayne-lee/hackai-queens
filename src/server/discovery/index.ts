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
import { extractPlanKeywords, matchesPlan, type PlanMatch } from "./brand-plan";
import { DISCOVERY_CITIES, getCity, inferCityFromText, resolveCity, type DiscoveryCity } from "./cities";
import { CATEGORY_PRIORITY, fetchOsmBusinesses, nameKeyOf } from "./osm";
import { scrapeCreatorsKey } from "./scrapecreators";
import { storeEvidenceThumbnails } from "./thumbnails";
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
      const item = items[index++];
      if (item !== undefined) await fn(item);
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
        ...(candidate.phone ? { phone: candidate.phone } : {}),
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
        phone: candidate.phone,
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
    only ? only.has(business.name.toLowerCase()) : options.force === true || !isFresh(business.checkedAt),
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

/**
 * Download any still-remote evidence thumbnails for a city (no API credits).
 * Use after importing older data; new checks store thumbnails automatically.
 */
export async function refreshEvidenceThumbnails(cityKey: string): Promise<{ businesses: number; stored: number }> {
  const rows = await db.localBusiness.findMany({ where: { cityKey, ugcEvidence: { contains: '"thumbnail":"http' } } });
  let stored = 0;
  for (const row of rows) {
    const before = parseUgcEvidence(row.ugcEvidence);
    const after = await storeEvidenceThumbnails(before);
    stored += after.filter((item, index) => item.thumbnail !== before[index]?.thumbnail).length;
    await db.localBusiness.update({ where: { id: row.id }, data: { ugcEvidence: stringifyJson(after) } });
  }
  return { businesses: rows.length, stored };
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

/** A video by an on-platform creator that features a local business. */
export type PlatformVideo = {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  creatorName: string;
  creatorHandle: string | null;
};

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
  /** Matches the creator's Personal Brand Plan (even with no UGC history). */
  planFit: boolean;
  creators: string[];
  /** Creator's mutuals who already made content for this business. */
  mutuals: string[];
  /** Ready-to-send message asking the first mutual for an intro. */
  introMessage: string | null;
  evidence: ReturnType<typeof parseUgcEvidence>;
  /** Videos on-platform creators made featuring this business. */
  platformVideos: PlatformVideo[];
};

type BusinessRow = Awaited<ReturnType<typeof db.localBusiness.findMany>>[number];

const compactText = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Does a caption mention this business (by @handle, or by its full name)? */
function mentionsBusiness(text: string, business: BusinessRow): boolean {
  const lower = text.toLowerCase();
  for (const handle of [business.igHandle, business.tiktokHandle]) {
    if (handle && lower.includes(`@${handle.toLowerCase()}`)) return true;
  }
  const name = compactText(nameKeyOf(business.name));
  return name.length >= 5 && compactText(text).includes(name);
}

/** On-platform creators' portfolio videos that feature these businesses. */
async function platformVideosByBusiness(businesses: BusinessRow[]): Promise<Map<string, PlatformVideo[]>> {
  const items = await db.portfolioItem.findMany({
    where: { type: "VIDEO" },
    include: { creator: { select: { name: true, handleTiktok: true, user: { select: { username: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  const result = new Map<string, PlatformVideo[]>();
  for (const business of businesses) {
    const videos = items
      .filter((item) => mentionsBusiness(`${item.title ?? ""} ${item.description ?? ""}`, business))
      .map((item) => ({
        id: item.id,
        url: item.url,
        thumbnailUrl: item.thumbnailUrl,
        title: item.title,
        creatorName: item.creator.name ?? item.creator.user.username,
        creatorHandle: item.creator.handleTiktok,
      }));
    if (videos.length) result.set(business.id, videos);
  }
  return result;
}

/** The creator's discovery city: their profile city, else inferred from captions. */
export async function creatorCity(creatorId: string) {
  const creator = await db.creatorProfile.findUnique({
    where: { id: creatorId },
    include: {
      connections: { select: { otherHandle: true } },
      portfolioItems: { select: { title: true, description: true } },
    },
  });
  if (!creator) return null;
  const fromProfile = resolveCity(creator.city);
  const city =
    fromProfile ??
    inferCityFromText(creator.portfolioItems.flatMap((item) => [item.title, item.description]));
  return city ? { creator, city, inferred: !fromProfile } : null;
}

/** Food categories creators can filter local brands by. */
export const LOCAL_CATEGORIES = ["cafe", "dessert", "food"] as const;
export type LocalCategory = (typeof LOCAL_CATEGORIES)[number];

export type LocalBusinessQuery = {
  /** View another supported city instead of the creator's own. */
  cityKey?: string;
  /** Free-text search over name / address. */
  search?: string;
  category?: LocalCategory;
  take?: number;
};

/** Supported cities for the picker, with how many spots we know in each. */
async function cityOptions() {
  const counts = await db.localBusiness.groupBy({ by: ["cityKey"], _count: { _all: true } });
  return DISCOVERY_CITIES.map((city) => ({
    key: city.key,
    name: city.name,
    region: city.region,
    businesses: counts.find((row) => row.cityKey === city.key)?._count._all ?? 0,
  }));
}

/** How many plan-matched (no-UGC-history) spots the curated feed reserves. */
const PLAN_FEED_SLOTS = 3;

/**
 * Curated default feed: evidence-backed businesses first, but reserve a few
 * slots for plan-matched spots so a city full of evidence-backed businesses
 * can't hide them entirely. `ranked` is already sorted (evidence first).
 */
function selectPlanAwareFeed(ranked: LocalRecommendation[], cap: number): LocalRecommendation[] {
  const isEvidence = (r: LocalRecommendation) =>
    r.ugcStatus === "CONFIRMED" || r.ugcStatus === "LIKELY" || r.platformVideos.length > 0;
  const planOnly = ranked.filter((r) => r.planFit && !isEvidence(r));
  if (!planOnly.length) return ranked.slice(0, cap);

  const reserved = Math.min(PLAN_FEED_SLOTS, planOnly.length);
  const out: LocalRecommendation[] = [];
  // 1) strongest evidence, leaving room for the reserved plan slots
  for (const item of ranked) {
    if (item.planFit && !isEvidence(item)) continue;
    if (out.length >= cap - reserved) break;
    out.push(item);
  }
  // 2) the reserved plan-matched spots
  for (const item of planOnly) {
    if (out.length >= cap) break;
    if (!out.includes(item)) out.push(item);
  }
  // 3) fill any remaining room in rank order
  for (const item of ranked) {
    if (out.length >= cap) break;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

export async function recommendLocalBusinesses(creatorId: string, query: LocalBusinessQuery = {}) {
  const located = await creatorCity(creatorId);
  const picked = query.cityKey ? getCity(query.cityKey) : null;
  const city = picked ?? located?.city ?? null;
  const cities = await cityOptions();
  const homeCityKey = located?.city.key ?? null;
  const creator =
    located?.creator ??
    (await db.creatorProfile.findUnique({
      where: { id: creatorId },
      include: { connections: { select: { otherHandle: true } } },
    }));
  if (!creator || !city) {
    return {
      city: picked ? { key: picked.key, name: picked.name, region: picked.region } : null,
      homeCityKey,
      cityInferred: false,
      supported: false as const,
      cities,
      searching: false,
      categoryCounts: null,
      recommendations: [],
      stats: null,
      discovery: null,
    };
  }
  const inferred = !picked && Boolean(located?.inferred);
  const search = query.search?.trim().toLowerCase() ?? "";
  const searching = Boolean(search || query.category);
  // The default (unfiltered) feed stays a short curated list.
  const take = searching ? (query.take ?? 40) : 12;

  const [rows, total, checked, discovery] = await Promise.all([
    db.localBusiness.findMany({ where: { cityKey: city.key }, take: 1000 }),
    db.localBusiness.count({ where: { cityKey: city.key } }),
    db.localBusiness.count({ where: { cityKey: city.key, checkedAt: { not: null } } }),
    db.job.findFirst({
      where: { type: "DISCOVER_LOCAL_BUSINESSES", payload: { contains: `"${city.key}"` } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true, finishedAt: true },
    }),
  ]);

  // A business is recommended with discovered creator evidence OR a video
  // from an on-platform creator featuring it. Searching/filtering shows every
  // matching spot, recommended ones first.
  const platformVideos = await platformVideosByBusiness(rows);
  // The creator's Personal Brand Plan adds keyword-matched businesses to the
  // roster even when no creator has made a video for them yet.
  const planKeywords = extractPlanKeywords(creator.brandPlan);
  const planMatches = new Map<string, PlanMatch>();
  for (const row of rows) planMatches.set(row.id, matchesPlan(row, planKeywords));
  const qualifies = (row: BusinessRow) => {
    const plan = planMatches.get(row.id);
    if (plan?.excluded) return false;
    return (
      row.ugcStatus === "CONFIRMED" ||
      row.ugcStatus === "LIKELY" ||
      platformVideos.has(row.id) ||
      plan?.fit === true
    );
  };
  const matchesSearch = (row: BusinessRow) =>
    !search ||
    row.name.toLowerCase().includes(search) ||
    (row.address ?? "").toLowerCase().includes(search) ||
    (row.igHandle ?? "").toLowerCase().includes(search.replace(/^@/, ""));
  const searched = rows.filter(matchesSearch);
  const categoryCounts = Object.fromEntries(
    LOCAL_CATEGORIES.map((category) => [category, searched.filter((row) => row.category === category).length]),
  ) as Record<LocalCategory, number>;
  const businesses = searching
    ? searched.filter((row) => !query.category || row.category === query.category)
    : rows.filter(qualifies);

  const clean = (value: string | null | undefined) => (value ?? "").toLowerCase().replace(/^@/, "").trim();

  const fits = nicheCategories(parseStringArray(creator.niche));
  const mine = new Set(creator.connections.map((connection) => clean(connection.otherHandle)));

  const ranked: LocalRecommendation[] = businesses
    .map((business) => {
      const creators = parseStringArray(business.ugcCreators);
      const mutuals = creators.filter((handle) => mine.has(clean(handle)));
      const niche = parseStringArray(creator.niche).slice(0, 2).join(" and ") || "UGC";
      const plan = planMatches.get(business.id);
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
        planFit: plan?.fit === true && plan.excluded !== true,
        creators: creators.slice(0, 6),
        mutuals,
        introMessage: mutuals[0]
          ? `Hey @${mutuals[0]}! I saw your video about ${business.name}. I make ${niche} content in ${city.name} and would love to work with them. Would you be open to introducing me? Happy to send my portfolio.`
          : null,
        evidence: parseUgcEvidence(business.ugcEvidence),
        platformVideos: platformVideos.get(business.id) ?? [],
      };
    })
    .sort((a, b) => {
      const score = (r: LocalRecommendation) =>
        r.ugcScore +
        (r.nicheFit ? 0.25 : 0) +
        (r.planFit ? 0.2 : 0) +
        (r.mutuals.length ? 0.5 : 0) +
        (r.platformVideos.length ? 0.3 : 0) +
        (r.ugcStatus === "CONFIRMED" ? 0.1 : 0);
      const recommended = (r: LocalRecommendation) =>
        r.ugcStatus === "CONFIRMED" || r.ugcStatus === "LIKELY" || r.platformVideos.length > 0;
      return (
        Number(recommended(b)) - Number(recommended(a)) ||
        score(b) - score(a) ||
        a.name.localeCompare(b.name)
      );
    });
  // Search/filter lists are paged as-is; the curated feed keeps evidence-backed
  // spots first but reserves a few slots so plan-matched ones still surface.
  const recommendations = searching ? ranked.slice(0, take) : selectPlanAwareFeed(ranked, take);


  return {
    city: { key: city.key, name: city.name, region: city.region },
    homeCityKey,
    cityInferred: inferred,
    supported: true as const,
    cities,
    searching,
    categoryCounts,
    recommendations,
    stats: { total, checked, recommended: recommendations.length, matches: businesses.length },
    discovery,
  };
}

/** One local business with all its creator videos (detail page). */
export async function localBusinessDetail(id: string) {
  const business = await db.localBusiness.findUnique({ where: { id } });
  if (!business) return null;
  const platformVideos = await platformVideosByBusiness([business]);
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
    note: business.ugcNote,
    creators: parseStringArray(business.ugcCreators),
    evidence: parseUgcEvidence(business.ugcEvidence),
    platformVideos: platformVideos.get(business.id) ?? [],
  };
}

/**
 * Fill missing phone numbers from OSM tags (Overpass is cached 7 days, so
 * this is usually free). Matches by name key, like discovery does.
 */
export async function refreshOsmPhones(cityKey: string): Promise<number> {
  const city = getCity(cityKey);
  if (!city) return 0;
  const osm = await fetchOsmBusinesses(city);
  const phones = new Map(osm.filter((b) => b.phone).map((b) => [b.nameKey, b.phone!]));
  const rows = await db.localBusiness.findMany({ where: { cityKey, phone: null }, select: { id: true, nameKey: true } });
  let count = 0;
  for (const row of rows) {
    const phone = phones.get(row.nameKey);
    if (!phone) continue;
    await db.localBusiness.update({ where: { id: row.id }, data: { phone } });
    count += 1;
  }
  return count;
}

// ---------------------------------------------------------------------------
// Snapshot (commit discovered data so every machine starts pre-loaded)
// ---------------------------------------------------------------------------

const SNAPSHOT_DIR = path.join(process.cwd(), "prisma", "data");
const snapshotPath = (cityKey: string) => path.join(SNAPSHOT_DIR, `local-businesses.${cityKey}.json`);

// `id` is included so detail links (/creator/local-brands/<id>) are the same
// on every machine that seeds from the snapshot.
const SNAPSHOT_FIELDS = [
  "id", "cityKey", "nameKey", "name", "category", "rawCategory", "address", "lat", "lng",
  "websiteUrl", "phone", "igHandle", "tiktokHandle", "igFollowers", "source", "sourceId",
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
  id: z.string().optional(),
  cityKey: z.string(),
  nameKey: z.string(),
  name: z.string(),
  checkedAt: z.string().nullable().optional(),
}).passthrough();

const IMPORT_CHUNK = 200;

/**
 * Load a committed snapshot (no network, no credits). The snapshot is the
 * source of truth: the city's existing rows are replaced by exactly what's in
 * the file. Returns rows imported (0 if there's no valid snapshot, in which
 * case the DB is left untouched).
 */
export async function importCitySnapshot(cityKey: string): Promise<number> {
  let raw: string;
  try {
    raw = await readFile(snapshotPath(cityKey), "utf8");
  } catch {
    return 0;
  }
  const parsed = z.object({ businesses: z.array(snapshotRowSchema) }).safeParse(JSON.parse(raw));
  if (!parsed.success) return 0;

  type CreateRow = Parameters<typeof db.localBusiness.create>[0]["data"];
  const rows = parsed.data.businesses
    .filter((row) => row.cityKey === cityKey)
    .map((row) => {
      const data = Object.fromEntries(
        SNAPSHOT_FIELDS.filter((field) => field in row && (row as Record<string, unknown>)[field] != null).map(
          (field) => [field, (row as Record<string, unknown>)[field]],
        ),
      ) as Record<string, unknown>;
      if (typeof data.checkedAt === "string") data.checkedAt = new Date(data.checkedAt);
      return data as CreateRow;
    });

  await db.$transaction(async (tx) => {
    await tx.localBusiness.deleteMany({ where: { cityKey } });
    for (let index = 0; index < rows.length; index += IMPORT_CHUNK) {
      await tx.localBusiness.createMany({ data: rows.slice(index, index + IMPORT_CHUNK) });
    }
  });

  // Only businesses with creator evidence produce KnownDeals (warm intros).
  const withEvidence = await db.localBusiness.findMany({
    where: { cityKey, NOT: { ugcEvidence: "[]" } },
    select: { id: true },
  });
  for (const business of withEvidence) await syncKnownDeals(business.id);
  return rows.length;
}

export type { DiscoveryCity };
