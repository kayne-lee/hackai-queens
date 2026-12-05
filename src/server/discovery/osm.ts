import { z } from "zod";

import { cached, DAY } from "~/server/cache";
import type { DiscoveryCity } from "./cities";

/**
 * Local business candidates from OpenStreetMap (Overpass API). Free, no key,
 * structured (name, category, address, website, sometimes socials).
 *
 * The public Overpass servers are often at capacity (HTTP 502/504), so we try
 * several mirrors in turn and cache the result for a week.
 */

const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const REQUEST_TIMEOUT_MS = 90_000;
const CACHE_TTL_MS = 7 * DAY;

/**
 * Normalized category → OSM tag filters. Current focus is food: cafes,
 * dessert spots and restaurants (first match wins, so dessert-cuisine cafes
 * and restaurants are classified as "dessert").
 */
type CategoryTag = { category: string; key: string; values: string[]; cuisine?: string[] };
const CATEGORY_TAGS: CategoryTag[] = [
  {
    category: "dessert",
    key: "amenity",
    values: ["cafe", "restaurant", "fast_food"],
    cuisine: ["dessert", "ice_cream", "frozen_yogurt", "donut", "crepe", "cake", "bubble_tea", "waffle", "gelato", "pastry"],
  },
  { category: "dessert", key: "amenity", values: ["ice_cream"] },
  { category: "dessert", key: "shop", values: ["bakery", "confectionery", "chocolate", "pastry"] },
  { category: "cafe", key: "amenity", values: ["cafe"] },
  { category: "cafe", key: "shop", values: ["coffee", "tea"] },
  { category: "food", key: "amenity", values: ["restaurant", "fast_food"] },
];

/** UGC-check priority (most UGC-friendly first). */
export const CATEGORY_PRIORITY = ["cafe", "dessert", "food"];

const elementSchema = z.object({
  type: z.string(),
  id: z.number(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  center: z.object({ lat: z.number(), lon: z.number() }).optional(),
  tags: z.record(z.string(), z.string()).default({}),
});

const responseSchema = z.object({ elements: z.array(elementSchema) });

export type OsmBusiness = {
  sourceId: string;
  name: string;
  nameKey: string;
  category: string;
  rawCategory: string;
  address?: string;
  lat?: number;
  lng?: number;
  websiteUrl?: string;
  phone?: string;
  igHandle?: string;
  tiktokHandle?: string;
  isChain: boolean;
};

/**
 * Chains that OSM often tags without `brand`, plus institutional kitchens.
 * Matched against `nameKeyOf(name)`; extend as you spot more.
 */
const CHAIN_NAME_KEYS = new Set([
  "beavertails", "purdy s", "balzac s", "big smoke burger", "kinton ramen", "fresh burrito",
  "pizza studio", "eggsquis", "coco frutti", "cocofruitti", "gotcha", "mio gelato",
  "score pizza", "columbus cafe and co", "columbus cafe", "noodlebox", "pho chopstix", "booster juice", "freshii", "osmow s",
  "mucho burrito", "thai express", "pita pit", "mr sub", "pizza pizza", "pizza nova",
  "chatime", "coco fresh tea and juice", "kelseys", "montana s", "boston pizza", "the works",
  "jack astor s", "milestones", "east side mario s", "st louis bar and grill", "baskin robbins",
  "dairy queen", "marble slab creamery", "cinnabon", "dairy queen grill and chill",
]);
const INSTITUTION_RE = /\b(mess|dining hall|cafeteria|canteen)\b/;

export function isChainName(nameKey: string): boolean {
  return CHAIN_NAME_KEYS.has(nameKey) || INSTITUTION_RE.test(nameKey);
}

export function nameKeyOf(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildQuery(city: DiscoveryCity): string {
  const [s, w, n, e] = city.bbox;
  // One clause per OSM key (cuisine refinement happens client-side).
  const byKey = new Map<string, Set<string>>();
  for (const { key, values } of CATEGORY_TAGS) {
    const set = byKey.get(key) ?? new Set<string>();
    values.forEach((value) => set.add(value));
    byKey.set(key, set);
  }
  const parts = [...byKey.entries()]
    .map(([key, values]) => `nwr["name"]["${key}"~"^(${[...values].join("|")})$"];`)
    .join("");
  return `[out:json][timeout:80][bbox:${s},${w},${n},${e}];(${parts});out center tags;`;
}

/** Pull a handle out of an OSM social tag (handle or full URL). */
function socialHandle(value: string | undefined, host: string): string | undefined {
  if (!value) return undefined;
  const fromUrl = new RegExp(`${host}/@?([A-Za-z0-9_.]+)`, "i").exec(value);
  const handle = (fromUrl?.[1] ?? value).replace(/^@/, "").trim();
  return /^[A-Za-z0-9_.]{2,30}$/.test(handle) ? handle.toLowerCase() : undefined;
}

function toBusiness(element: z.infer<typeof elementSchema>): OsmBusiness | null {
  const tags = element.tags;
  const name = tags.name?.trim();
  if (!name) return null;

  const cuisines = (tags.cuisine ?? "").toLowerCase().split(/[;,]\s*/);
  const match = CATEGORY_TAGS.find(({ key, values, cuisine }) => {
    const value = tags[key];
    if (value === undefined || !values.includes(value)) return false;
    return !cuisine || cuisine.some((c) => cuisines.includes(c));
  });
  if (!match) return null;

  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  const website = tags.website ?? tags["contact:website"] ?? tags.url;

  return {
    sourceId: `${element.type}/${element.id}`,
    name,
    nameKey: nameKeyOf(name),
    category: match.category,
    rawCategory: `${match.key}=${tags[match.key]}`,
    address: street || undefined,
    lat: element.lat ?? element.center?.lat,
    lng: element.lon ?? element.center?.lon,
    websiteUrl: website && /^https?:\/\//i.test(website) ? website : website ? `https://${website}` : undefined,
    phone: (tags.phone ?? tags["contact:phone"] ?? tags["contact:mobile"])?.split(";")[0]?.trim() || undefined,
    igHandle: socialHandle(tags["contact:instagram"] ?? tags.instagram, "instagram\\.com"),
    tiktokHandle: socialHandle(tags["contact:tiktok"] ?? tags.tiktok, "tiktok\\.com"),
    // Chains aren't "local businesses" for our purposes.
    isChain: Boolean(tags.brand ?? tags["brand:wikidata"]),
  };
}

async function queryOverpass(query: string): Promise<unknown> {
  const errors: string[] = [];
  for (const mirror of OVERPASS_MIRRORS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(mirror, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": "ugc-local-discovery/0.1",
        },
        body: new URLSearchParams({ data: query }),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok || !text.trimStart().startsWith("{")) {
        errors.push(`${new URL(mirror).host}: HTTP ${response.status}`);
        continue;
      }
      return JSON.parse(text) as unknown;
    } catch (error) {
      errors.push(`${new URL(mirror).host}: ${error instanceof Error ? error.message : "failed"}`);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`All Overpass mirrors failed (${errors.join("; ")})`);
}

/**
 * Independent local businesses in a city, deduped by name (multi-location
 * businesses collapse to one). Chains are dropped. Cached for 7 days.
 */
export async function fetchOsmBusinesses(city: DiscoveryCity): Promise<OsmBusiness[]> {
  const query = buildQuery(city);
  const raw = await cached(`osm:${city.key}:${query}`, CACHE_TTL_MS, () => queryOverpass(query));
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Unexpected Overpass response shape");

  const byName = new Map<string, OsmBusiness>();
  for (const element of parsed.data.elements) {
    const business = toBusiness(element);
    if (!business || business.isChain || !business.nameKey || isChainName(business.nameKey)) continue;
    const existing = byName.get(business.nameKey);
    if (!existing) {
      byName.set(business.nameKey, business);
    } else {
      // Merge: keep whichever details we have.
      existing.websiteUrl ??= business.websiteUrl;
      existing.phone ??= business.phone;
      existing.igHandle ??= business.igHandle;
      existing.tiktokHandle ??= business.tiktokHandle;
      existing.address ??= business.address;
    }
  }
  return [...byName.values()];
}
