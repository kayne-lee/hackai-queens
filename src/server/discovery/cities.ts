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
