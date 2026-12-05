/**
 * Cities we run local-business discovery for. Add a city here to support it:
 * the bbox drives the OpenStreetMap query, and `aliases` map free-form creator
 * input ("Kingston, ON", "ygk") onto the city key.
 */

export type DiscoveryCity = {
  key: string;
  name: string;
  region: string;
  country: string;
  /** [south, west, north, east] */
  bbox: [number, number, number, number];
  center: { lat: number; lng: number };
  /** Words used to sanity-check social profiles / search hits as local. */
  localTerms: string[];
  aliases: string[];
  /** Hashtags/words in a creator's captions that place them in this city. */
  hashtags: string[];
};

export const DISCOVERY_CITIES: DiscoveryCity[] = [
  {
    key: "kingston-on",
    name: "Kingston",
    region: "ON",
    country: "CA",
    bbox: [44.2, -76.62, 44.3, -76.42],
    center: { lat: 44.2312, lng: -76.486 },
    localTerms: ["kingston", "ygk", "ontario", "queen's", "queens", "limestone"],
    aliases: [
      "kingston",
      "kingston on",
      "kingston ont",
      "kingston ontario",
      "kingston ontario canada",
      "kingston on canada",
      "kingston canada",
      "ygk",
    ],
    hashtags: ["kingstonontario", "kingstonon", "ygk", "queensuniversity", "queensu", "downtownkingston", "kingstoncanada"],
  },
  {
    key: "toronto-on",
    name: "Toronto",
    region: "ON",
    country: "CA",
    // Downtown core only (Ossington → St. Lawrence, waterfront → Bloor/Annex):
    // all of Toronto is several thousand food spots.
    bbox: [43.638, -79.425, 43.672, -79.365],
    center: { lat: 43.6532, lng: -79.3832 },
    localTerms: ["toronto", "the6ix", "6ix", "ontario", "kensington", "queen west", "ossington", "annex", "yorkville", "chinatown", "uoft", "tmu"],
    aliases: [
      "toronto",
      "toronto on",
      "toronto ont",
      "toronto ontario",
      "toronto ontario canada",
      "toronto on canada",
      "toronto canada",
      "downtown toronto",
      "the six",
      "the 6ix",
      "6ix",
      "to",
    ],
    hashtags: ["torontofood", "torontofoodie", "torontoeats", "torontocafe", "the6ix", "torontolife", "downtowntoronto", "uoft", "tmu", "torontoontario"],
  },
];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve free-form city text to a supported discovery city, if any. */
export function resolveCity(input: string | null | undefined): DiscoveryCity | null {
  if (!input) return null;
  const value = normalize(input);
  if (!value) return null;
  return (
    DISCOVERY_CITIES.find(
      (city) => city.key === input.trim().toLowerCase() || city.aliases.includes(value),
    ) ?? null
  );
}

export function getCity(key: string): DiscoveryCity | null {
  return DISCOVERY_CITIES.find((city) => city.key === key) ?? null;
}

/**
 * Guess a creator's city from their captions (e.g. "#kingstonontario",
 * "#queensuniversity") when they haven't set one. Needs 1+ distinctive tag.
 */
export function inferCityFromText(texts: (string | null | undefined)[]): DiscoveryCity | null {
  const words = new Set(
    texts
      .join(" ")
      .toLowerCase()
      .match(/[a-z0-9_]+/g) ?? [],
  );
  let best: { city: DiscoveryCity; hits: number } | null = null;
  for (const city of DISCOVERY_CITIES) {
    const hits = city.hashtags.filter((tag) => words.has(tag)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { city, hits };
  }
  return best?.city ?? null;
}
