import { z } from "zod";

import { extractJson, type UgcEvidence } from "~/lib/json";
import { cached, DAY } from "~/server/cache";
import { runAgentPrompt } from "~/server/opencode/client";
import type { DiscoveryCity } from "./cities";
import { nameKeyOf } from "./osm";
import { storeEvidenceThumbnails } from "./thumbnails";
import {
  googleSearch,
  instagramProfile,
  tiktokKeywordSearch,
  type IgProfile,
} from "./scrapecreators";

/**
 * Decide whether a local business already works with UGC creators.
 *
 * Signals (all via ScrapeCreators, all cached):
 *  1. Resolve the business's Instagram handle (OSM tag → website links →
 *     Google search, sanity-checked against the IG profile).
 *  2. IG profile: recent collab posts (authored/co-authored by another
 *     account) and posts tagging a few people (crowded lineups are ignored).
 *  3. TikTok keyword search: videos by others that name the business.
 *  4. An LLM pass (OpenCode, cached) keeps only real UGC creators, dropping
 *     bands, venues, tourism/city accounts, promoters; keyword fallback.
 * Paid-partnership flags and #ad / #gifted captions weigh more. Scoring is
 * deterministic over the classified evidence.
 *
 * (IG tagged-posts was dropped: for a test business it returned only the
 * business's own 2018-era posts with no dates — a wasted credit.)
 */

export type UgcStatus = "CONFIRMED" | "LIKELY" | "NONE_FOUND" | "ERROR";

export type UgcCheckInput = {
  name: string;
  websiteUrl?: string | null;
  igHandle?: string | null;
  tiktokHandle?: string | null;
};

export type UgcCheckResult = {
  status: UgcStatus;
  score: number;
  igHandle?: string;
  tiktokHandle?: string;
  igFollowers?: number;
  evidence: UgcEvidence[];
  creators: string[];
  note: string;
  creditsUsedEstimate: number;
};

const SPONSORED_RE =
  /#(ad|ads|sponsored|gifted|partner|partnership|paidpartnership|collab|ambassador|pr|ugc|influencer)\b|paid partnership|in partnership with|partnered with|gifted by|thank(s| you) to @|pr package|use (my )?code|discount code|#\w*(ugc|creator)\w*/i;

const MAX_EVIDENCE = 12;
const RECENT_DAYS = 365 * 2;

const GENERIC_NAME_WORDS = new Set([
  "the", "and", "of", "cafe", "café", "coffee", "restaurant", "bar", "pub", "grill",
  "kitchen", "co", "company", "shop", "store", "studio", "salon", "spa", "kingston",
  "house", "boutique", "bakery", "inc", "ltd", "fitness", "gym", "eatery", "bistro",
]);

const RESERVED_IG_PATHS = new Set([
  "p", "reel", "reels", "explore", "accounts", "stories", "tv", "about", "legal",
  "developer", "direct", "sharer", "share", "web", "popular", "tags", "locations",
]);

export function distinctiveTokens(name: string): string[] {
  return nameKeyOf(name)
    .split(" ")
    .filter((token) => token.length >= 3 && !GENERIC_NAME_WORDS.has(token));
}

function isRecent(postedAt?: string): boolean {
  if (!postedAt) return true;
  const time = Date.parse(postedAt);
  return Number.isNaN(time) || Date.now() - time < RECENT_DAYS * DAY;
}

function truncate(text: string, max = 220): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// ---------------------------------------------------------------------------
// Handle resolution
// ---------------------------------------------------------------------------

function handlesFromText(text: string): { ig: string[]; tiktok: string[] } {
  const ig = new Set<string>();
  for (const match of text.matchAll(/instagram\.com\/([A-Za-z0-9_.]{2,30})/gi)) {
    const handle = (match[1] ?? "").toLowerCase().replace(/\.$/, "");
    if (handle && !RESERVED_IG_PATHS.has(handle)) ig.add(handle);
  }
  const tiktok = new Set<string>();
  for (const match of text.matchAll(/tiktok\.com\/@([A-Za-z0-9_.]{2,30})/gi)) {
    if (match[1]) tiktok.add(match[1].toLowerCase());
  }
  return { ig: [...ig], tiktok: [...tiktok] };
}

/** Social links from the business website (plain fetch, cached 7 days). */
async function handlesFromWebsite(url: string): Promise<{ ig: string[]; tiktok: string[] }> {
  return cached(`site-socials:v2:${url}`, 7 * DAY, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "Mozilla/5.0 (compatible; ugc-local-discovery/0.1)" },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!response.ok) return { ig: [], tiktok: [] };
      const html = (await response.text()).slice(0, 600_000);
      return handlesFromText(html);
    } catch {
      return { ig: [], tiktok: [] };
    } finally {
      clearTimeout(timer);
    }
  });
}

/** How well a handle/display name matches the business name (0..1). */
function nameMatch(text: string, name: string): number {
  const compact = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const tokens = distinctiveTokens(name);
  if (!tokens.length) return compact.includes(nameKeyOf(name).replace(/\s/g, "")) ? 1 : 0;
  return tokens.filter((token) => compact.includes(token)).length / tokens.length;
}

/**
 * Does this IG profile plausibly belong to this business in this city?
 * Full name match in username/display name is enough; a partial match also
 * needs a local term (city, "ygk", ...) in the profile.
 */
function profileMatches(profile: IgProfile, name: string, city: DiscoveryCity): boolean {
  const identity = `${profile.username} ${profile.fullName ?? ""}`;
  const score = nameMatch(identity, name);
  if (score >= 1) return true;
  const haystack = `${identity} ${profile.bio ?? ""}`.toLowerCase();
  return score >= 0.5 && city.localTerms.some((term) => haystack.includes(term));
}

/** Most name-like handles first; drop handles that don't resemble the name. */
function rankHandles(handles: string[], name: string): string[] {
  return handles
    .map((handle) => ({ handle, score: nameMatch(handle, name) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.handle);
}

async function resolveInstagram(
  input: UgcCheckInput,
  city: DiscoveryCity,
  usage: { credits: number },
): Promise<{ profile: IgProfile | null; tiktok?: string }> {
  let tiktok = input.tiktokHandle ?? undefined;

  const tryHandle = async (handle: string | undefined, verify: boolean) => {
    if (!handle) return null;
    usage.credits += 1;
    const profile = await instagramProfile(handle);
    if (!profile) return null;
    return !verify || profileMatches(profile, input.name, city) ? profile : null;
  };

  // 1. Known handle (from OSM or a previous run): trust it.
  let profile = await tryHandle(input.igHandle ?? undefined, false);
  if (profile) return { profile, tiktok };

  // 2. Website social links (sites also embed unrelated IG links, so rank by
  //    name similarity and verify).
  if (input.websiteUrl) {
    const fromSite = await handlesFromWebsite(input.websiteUrl);
    tiktok ??= rankHandles(fromSite.tiktok, input.name)[0];
    profile = await tryHandle(rankHandles(fromSite.ig, input.name)[0], true);
    if (profile) return { profile, tiktok };
  }

  // 3. Google search (query is city-scoped), verified against the profile.
  usage.credits += 1;
  const results = await googleSearch(`"${input.name}" ${city.name} ${city.region} instagram`);
  const urls = results.map((result) => result.url).join(" ");
  const found = handlesFromText(urls);
  tiktok ??= rankHandles(found.tiktok, input.name)[0];

  for (const candidate of rankHandles(found.ig, input.name).slice(0, 2)) {
    profile = await tryHandle(candidate, true);
    if (profile) return { profile, tiktok };
  }
  return { profile: null, tiktok };
}

// ---------------------------------------------------------------------------
// Creator classification
// ---------------------------------------------------------------------------

/** Accounts that show up around venues but aren't hireable UGC creators. */
const NON_CREATOR_RE =
  /(visit|tourism|downtown|city|events?$|events?[._]|music|band|official|dj|records|bia$|^bia|live$|queens|university|press|radio|news|magazine|media$|market|festival|theatre|theater|church|club$|hotel|inn$)/i;

export type UgcCandidate = { handle: string; kinds: string[]; followers?: number; captions: string[] };
type Candidate = UgcCandidate;

const classificationSchema = z.object({ creators: z.array(z.string()) });

/**
 * Split candidate handles into real UGC creators vs everyone else (performers,
 * venues, tourism/city accounts, promoters, staff). Uses the OpenCode LLM
 * (cached 30 days); falls back to a keyword heuristic if it is unavailable.
 */
export async function classifyCreators(
  businessName: string,
  city: DiscoveryCity,
  candidates: Candidate[],
  options: { skipCache?: boolean } = {},
): Promise<{ creators: Set<string>; method: "llm" | "heuristic" }> {
  const heuristic = () => ({
    creators: new Set(candidates.filter((c) => !NON_CREATOR_RE.test(c.handle)).map((c) => c.handle)),
    method: "heuristic" as const,
  });
  if (!candidates.length) return { creators: new Set(), method: "heuristic" };

  const lines = candidates
    .slice(0, 25)
    .map(
      (c) =>
        `- @${c.handle} [${[...new Set(c.kinds)].join(", ")}${c.followers != null ? `, ${c.followers} followers` : ""}]: ${c.captions
          .slice(0, 2)
          .map((caption) => `"${caption.slice(0, 140)}"`)
          .join(" / ")}`,
    )
    .join("\n");
  const prompt = `You classify social accounts that appeared alongside "${businessName}", a food business in ${city.name}, ${city.region}, ${city.country}.
A UGC CREATOR is a person who makes content about food, places or lifestyle and could be hired by a business: food bloggers/reviewers, local or student influencers, lifestyle/travel creators, people posting a review or "spot" video.
NOT creators: musicians/bands/DJs/performers, other businesses or venues, event promoters, tourism boards, BIAs or city accounts, universities/clubs, media outlets, staff or friends.
Accounts (kind, followers, captions):
${lines}
Respond with ONLY JSON: {"creators":["handle", ...]} listing only the UGC creators (handles without @). Use an empty array if none.`;

  try {
    const key = `ugc-classify:v1:${businessName}:${candidates.map((c) => c.handle).sort().join(",")}`;
    const run = async () => {
      const text = await runAgentPrompt(prompt, 60_000);
      const parsed = extractJson(text, classificationSchema);
      if (!parsed) throw new Error("unparseable classification");
      return parsed;
    };
    const result = options.skipCache ? await run() : await cached(key, 30 * DAY, run);
    const allowed = new Set(candidates.map((c) => c.handle));
    return {
      creators: new Set(
        result.creators.map((h) => h.replace(/^@/, "").toLowerCase()).filter((h) => allowed.has(h)),
      ),
      method: "llm",
    };
  } catch {
    return heuristic();
  }
}

// ---------------------------------------------------------------------------
// Check
// ---------------------------------------------------------------------------

/** Business posts that tag more people than this are lineups/events, not collabs. */
const MAX_TAGS_PER_POST = 4;

export async function checkBusinessUgc(
  input: UgcCheckInput,
  city: DiscoveryCity,
): Promise<UgcCheckResult> {
  const usage = { credits: 0 };
  const raw: UgcEvidence[] = [];
  const followers = new Map<string, number>();
  const notes: string[] = [];

  const { profile, tiktok } = await resolveInstagram(input, city, usage);
  const own = new Set(
    [profile?.username, tiktok, input.igHandle, input.tiktokHandle]
      .filter((handle): handle is string => Boolean(handle))
      .map((handle) => handle.toLowerCase()),
  );

  const add = (item: UgcEvidence) => {
    if (own.has(item.creatorHandle) || !isRecent(item.postedAt)) return;
    raw.push(item);
  };

  if (profile) {
    for (const post of profile.posts) {
      const sponsored = post.paidPartnership || SPONSORED_RE.test(post.caption);
      const base = {
        platform: "INSTAGRAM" as const,
        url: post.url,
        caption: truncate(post.caption),
        thumbnail: post.thumbnail,
        postedAt: post.postedAt,
        sponsored,
      };
      // Collab posts: the other account authored it, or co-authored it.
      const collaborators = new Set(
        [post.owner, ...post.coauthors].filter((h): h is string => Boolean(h) && !own.has(h!)),
      );
      for (const handle of collaborators) {
        add({ ...base, kind: "COAUTHOR", creatorHandle: handle, weight: 3 });
      }
      if (post.taggedUsers.length <= MAX_TAGS_PER_POST) {
        for (const tagged of post.taggedUsers) {
          if (collaborators.has(tagged)) continue;
          add({ ...base, kind: "BUSINESS_TAG", creatorHandle: tagged, weight: sponsored ? 2 : 0.5 });
        }
      }
    }
  } else {
    notes.push("No Instagram account found");
  }

  // TikTok videos by others naming the business.
  try {
    usage.credits += 1;
    const videos = await tiktokKeywordSearch(`${input.name} ${city.name}`);
    const phrase = nameKeyOf(input.name);
    const tokens = distinctiveTokens(input.name);
    for (const video of videos.slice(0, 20)) {
      const caption = nameKeyOf(video.caption);
      const lower = video.caption.toLowerCase();
      const mentionsHandle = [...own].some((handle) => lower.includes(`@${handle}`));
      const mentionsName =
        caption.includes(phrase) && (tokens.length > 0 || city.localTerms.some((term) => lower.includes(term)));
      if (!mentionsHandle && !mentionsName) continue;
      if (video.authorFollowers != null) followers.set(video.author, video.authorFollowers);
      const sponsored = video.paidPartnership || SPONSORED_RE.test(video.caption);
      const reach = (video.views ?? 0) >= 2_000 ? 0.5 : 0;
      add({
        kind: "TIKTOK_MENTION",
        platform: "TIKTOK",
        creatorHandle: video.author,
        url: video.url,
        caption: truncate(video.caption),
        thumbnail: video.thumbnail,
        views: video.views,
        postedAt: video.postedAt,
        sponsored,
        weight: (sponsored ? 3 : 1) + reach,
      });
    }
  } catch (error) {
    notes.push(`TikTok search unavailable (${error instanceof Error ? error.message : "error"})`);
  }

  // Keep only real UGC creators (not bands, venues, tourism accounts, ...).
  const candidates = new Map<string, Candidate>();
  for (const item of raw) {
    const entry = candidates.get(item.creatorHandle) ?? {
      handle: item.creatorHandle,
      kinds: [],
      followers: followers.get(item.creatorHandle),
      captions: [],
    };
    entry.kinds.push(item.kind);
    if (item.caption) entry.captions.push(item.caption);
    candidates.set(item.creatorHandle, entry);
  }
  const { creators: creatorSet, method } = await classifyCreators(input.name, city, [...candidates.values()]);
  const evidence = raw.filter((item) => creatorSet.has(item.creatorHandle));
  const filteredOut = candidates.size - creatorSet.size;

  // Keep the strongest piece of evidence per creator+post, best first.
  const seen = new Set<string>();
  const ranked = evidence
    .sort((a, b) => b.weight - a.weight)
    .filter((item) => {
      const key = `${item.creatorHandle}:${item.url ?? item.kind}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  // Score counts each creator once (their best signal) so one superfan
  // posting 20 times doesn't look like a UGC program.
  const bestPerCreator = new Map<string, number>();
  for (const item of ranked) {
    bestPerCreator.set(item.creatorHandle, Math.max(bestPerCreator.get(item.creatorHandle) ?? 0, item.weight));
  }
  const total = [...bestPerCreator.values()].reduce((sum, weight) => sum + weight, 0);
  const hasStrong = ranked.some((item) => item.weight >= 3);
  const creators = [...bestPerCreator.entries()].sort((a, b) => b[1] - a[1]).map(([handle]) => handle);

  const status: UgcStatus = hasStrong && total >= 3 ? "CONFIRMED" : total >= 2 ? "LIKELY" : "NONE_FOUND";
  const summary =
    status === "NONE_FOUND"
      ? "No creator collaborations found"
      : `${creators.length} creator${creators.length === 1 ? "" : "s"} featured them` +
        (ranked.some((item) => item.sponsored) ? " (incl. sponsored/gifted posts)" : "");
  if (filteredOut > 0) notes.push(`${filteredOut} non-creator account${filteredOut === 1 ? "" : "s"} ignored (${method})`);

  return {
    status,
    score: Math.min(1, total / 8),
    igHandle: profile?.username,
    tiktokHandle: tiktok,
    igFollowers: profile?.followers,
    evidence: await storeEvidenceThumbnails(ranked.slice(0, MAX_EVIDENCE)),
    creators: creators.slice(0, 20),
    note: [summary, ...notes].join(" · "),
    creditsUsedEstimate: usage.credits,
  };
}
