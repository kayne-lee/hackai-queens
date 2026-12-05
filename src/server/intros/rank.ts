import { createHash } from "node:crypto";

import { z } from "zod";

import { extractJson, parseStringArray } from "~/lib/json";
import { db } from "~/server/db";
import { tiktokProfileFeed, type TikTokProfileFeed } from "~/server/discovery/scrapecreators";
import { brandBrief, type BrandBrief } from "~/server/intros/brand-brief";
import {
  businessContext,
  creatorContext,
  findCommonGround,
  type CreatorContext,
} from "~/server/intros/draft";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * Agentic curation of warm intros: which person in your circle is the best
 * path to which brand, for *you*.
 *
 * Research (all cached): each person's TikTok bio + latest videos, each
 * brand's brief, and the deal itself (recent? paid? still open?). Then one
 * model pass ranks every intro on
 *   1. how similar the person's content is to the creator's,
 *   2. how well the brand fits the creator's content and direction,
 *   3. how real and current the deal looks (recent, paid/gifted),
 *   4. whether the brand is still operating (closing → bottom),
 *   5. relationship strength (mutual > follower),
 * and returns a score plus a one-line reason per intro.
 *
 * A deterministic score from the same signals orders the list until the
 * model's ranking is ready, and is the fallback when the model is down.
 * Rankings are cached in memory (not the database) per creator + candidate
 * set + the profile fields the ranker reads, so page loads reuse them until
 * something relevant changes or the server restarts. `ensureRanking` runs at
 * most one ranking per creator at a time, in the background.
 */

const RANK_TIMEOUT_MS = 90_000;
const RANK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CANDIDATES = 30;
const CACHE_VERSION = "v4";

/** Below this the ranker is saying "skip it" (closed, closing, no fit): hidden. */
export const SKIP_BELOW = 25;
/** At or above this an intro gets the #recommended sticker. */
export const RECOMMENDED_AT = 60;

export type IntroCandidate = {
  id: string;
  personHandle: string;
  relation: "MUTUAL" | "FOLLOWER";
  businessHandle: string;
  localBusinessId: string | null;
  businessName: string;
  stage: string;
  postedAt: string | null;
  sponsored: boolean;
  views?: number;
};

export type IntroRank = { score: number; reason: string };
export type IntroRanking = {
  status: "ready" | "pending" | "fallback";
  ranks: Record<string, IntroRank>;
};

const clean = (handle: string) => handle.replace(/^@/, "").trim().toLowerCase();

function rankKey(creatorId: string, candidates: IntroCandidate[], creatorStamp: string): string {
  // creatorStamp is the profile text the ranker reads, so stat refreshes and
  // other profile writes don't trigger a re-rank.
  const hash = createHash("sha1")
    .update([creatorStamp, ...candidates.map((c) => c.id).sort()].join("|"))
    .digest("hex")
    .slice(0, 16);
  return `intro-rank:${CACHE_VERSION}:${creatorId}:${hash}`;
}

const CLOSING_RE = /\b(permanently closed|temporarily closed|is closing|announced (?:it is|it's) closing|closing (?:its|their) doors|has closed|now closed|closed for good)\b/i;

function isClosing(brief: BrandBrief | null): boolean {
  return Boolean(brief?.summary && CLOSING_RE.test(brief.summary));
}

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------

type Researched = {
  candidate: IntroCandidate;
  feed: TikTokProfileFeed | null;
  brief: BrandBrief | null;
  common: string[];
  postCaption: string | null;
};

async function research(creator: CreatorContext, candidates: IntroCandidate[]): Promise<Researched[]> {
  // People and brands repeat across intros; fetch each once.
  const people = [...new Set(candidates.map((c) => clean(c.personHandle)))];
  const brands = [...new Set(candidates.map((c) => c.localBusinessId).filter((id): id is string => Boolean(id)))];

  const feeds = new Map<string, TikTokProfileFeed | null>();
  const briefs = new Map<string, BrandBrief | null>();
  const queue: (() => Promise<void>)[] = [
    ...people.map((p) => async () => {
      feeds.set(p, await tiktokProfileFeed(p).catch(() => null));
    }),
    ...brands.map((id) => async () => {
      briefs.set(id, await brandBrief(id).catch(() => null));
    }),
  ];
  // A few at a time: these are cached after the first run.
  const workers = Array.from({ length: 3 }, async () => {
    for (let task = queue.shift(); task; task = queue.shift()) await task();
  });
  await Promise.all(workers);

  const out: Researched[] = [];
  for (const candidate of candidates) {
    const person = clean(candidate.personHandle);
    const feed = feeds.get(person) ?? null;
    const business = await businessContext(person, {
      localBusinessId: candidate.localBusinessId ?? undefined,
      businessHandle: candidate.businessHandle,
    });
    out.push({
      candidate,
      feed,
      brief: candidate.localBusinessId ? (briefs.get(candidate.localBusinessId) ?? null) : null,
      common: findCommonGround(creator, feed, business),
      postCaption: business.posts[0]?.caption ?? null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Deterministic score (instant order + fallback)
// ---------------------------------------------------------------------------

function monthsAgo(iso: string | null): number | null {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? null : (Date.now() - time) / (30 * 24 * 60 * 60 * 1000);
}

/** Cheap score from what we already know, no fetching. */
export function quickScore(candidate: IntroCandidate): number {
  let score = 40;
  if (candidate.relation === "MUTUAL") score += 15;
  if (candidate.stage === "ACTIVE") score += 10;
  if (candidate.sponsored) score += 10;
  const age = monthsAgo(candidate.postedAt);
  if (age !== null) score += age < 3 ? 10 : age < 12 ? 5 : 0;
  return score;
}

/** A reason that is really a verdict against the intro. */
const MISMATCH_RE =
  /\b(off|outside|not) (your|the creator's) (niche|lane|style|content)|\bdifferent (niche|content|audience)|\bbut (a |an |their )?[\w-]+ (niche|content|account)\b|\bno (real )?(fit|overlap)\b/i;

function researchedScore(item: Researched): IntroRank {
  let score = quickScore(item.candidate) + Math.min(item.common.length, 3) * 8;
  const closing = isClosing(item.brief);
  if (closing) score = Math.min(score, SKIP_BELOW - 15);
  const reason = closing
    ? `${item.candidate.businessName} looks like it's closing`
    : (item.common[0] ?? (item.candidate.sponsored ? "They had a paid collab there" : "They've posted for this brand"));
  return { score: Math.max(0, Math.min(100, score)), reason };
}

// ---------------------------------------------------------------------------
// Model ranking
// ---------------------------------------------------------------------------

const rankSchema = z.object({
  ranked: z
    .array(
      z.object({
        id: z.string(),
        score: z.number().min(0).max(100),
        reason: z.string().max(120),
        skip: z.boolean().optional(),
        /** Does the person make content like the creator's? "no" hides it. */
        similar: z.enum(["yes", "partly", "no"]).optional(),
      }),
    )
    .min(1),
});

function describeCreator(creator: CreatorContext): string {
  return [
    `Name: ${creator.name ?? creator.username}`,
    creator.city && `City: ${creator.city.name}`,
    parseStringArray(creator.niche).length && `Niche: ${parseStringArray(creator.niche).join(", ")}`,
    creator.bio && `Bio: ${creator.bio.replace(/\s+/g, " ").slice(0, 200)}`,
    creator.brandPlan && `Direction: ${creator.brandPlan.replace(/\s+/g, " ").slice(0, 400)}`,
    creator.captions.length &&
      `Recent videos: ${creator.captions.slice(0, 8).map((c) => `"${c.replace(/\s+/g, " ").slice(0, 80)}"`).join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function describeCandidate(item: Researched): string {
  const { candidate, feed, brief, common, postCaption } = item;
  const age = monthsAgo(candidate.postedAt);
  return [
    `id: ${candidate.id}`,
    `Person: @${clean(candidate.personHandle)} (${candidate.relation === "MUTUAL" ? "mutual" : "follows the creator"})`,
    feed?.bio && `  Bio: ${feed.bio.replace(/\s+/g, " ").slice(0, 160)}`,
    feed?.videos.length &&
      `  Their recent videos: ${feed.videos.slice(0, 5).map((v) => `"${v.caption.replace(/\s+/g, " ").slice(0, 70)}"`).join("; ")}`,
    `Brand: ${candidate.businessName}${brief?.ai ? `: ${brief.summary}` : ""}`,
    brief?.knownFor.length && `  Known for: ${brief.knownFor.join(", ")}`,
    `Deal: ${candidate.sponsored ? "paid/gifted post" : "organic post"}${age !== null ? `, ${Math.round(age)} months ago` : ""}${postCaption ? `, caption "${postCaption.replace(/\s+/g, " ").slice(0, 120)}"` : ""}`,
    common.length && `  Common ground: ${common.join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildPrompt(creator: CreatorContext, items: Researched[]): string {
  return `You're curating warm-intro opportunities for a UGC creator. Each one is a person in their circle who already made content for a local brand; the creator would ask that person for an intro to the brand.

Rank them best first for THIS creator. Weigh, in order:
1. Content similarity: does the person make content like the creator (topics, style, school/city, audience)? A similar creator's intro is more credible and the brand clearly likes that kind of content.
2. Brand fit: does the brand suit the creator's content and direction?
3. Deal quality: recent, paid or gifted beats old and organic.
4. The brand must still be operating. Anything closed or closing goes to the bottom with a low score.
5. Relationship: a mutual is warmer than a follower.

Only show intros the creator should actually act on. For each intro first decide "similar": "yes" if the person makes the same kind of content as the creator, "partly" if they overlap on something real (same school/city lifestyle, same format), "no" if their content is in a different niche (e.g. a literature or food-review account for a tech/campus-life creator). Any "no" is skipped and hidden, however good the deal is.

Then return a score 0-100, "skip": true if it isn't worth pursuing (similar "no", closed or closing brand, the brand doesn't suit the creator), and a reason: under 10 words, concrete, addressed to the creator, no em dashes, and refer to the person as "they" (never he/she). Examples: "Both post Queen's campus life", "Paid collab last month, close to your style". Never write a reason that argues against the intro ("off your niche", "but literature niche"); if that's your verdict, it's a skip.

Reply with ONLY JSON: {"ranked": [{"id": string, "similar": "yes" | "partly" | "no", "score": number, "skip": boolean, "reason": string}]} containing every id once.

Creator:
${describeCreator(creator)}

Intros:
${items.map(describeCandidate).join("\n\n")}`;
}

async function computeRanking(creator: CreatorContext, candidates: IntroCandidate[]): Promise<IntroRanking> {
  const items = await research(creator, candidates);
  const fallback: Record<string, IntroRank> = Object.fromEntries(items.map((i) => [i.candidate.id, researchedScore(i)]));
  try {
    const parsed = extractJson(await runAgentPrompt(buildPrompt(creator, items), RANK_TIMEOUT_MS), rankSchema);
    if (!parsed) return { status: "fallback", ranks: fallback };
    const ranks: Record<string, IntroRank> = { ...fallback };
    let matched = 0;
    const closing = new Set(items.filter((i) => isClosing(i.brief)).map((i) => i.candidate.id));
    for (const row of parsed.ranked) {
      if (!ranks[row.id]) continue;
      // Closed/closing brands, off-niche people and reasons that argue
      // against the intro are always skips, whatever the model scored them
      // (in testing it scored "off your niche" intros 30-40, above the cutoff).
      const skip =
        row.skip === true ||
        row.similar === "no" ||
        MISMATCH_RE.test(row.reason) ||
        closing.has(row.id);
      ranks[row.id] = {
        score: skip ? Math.min(row.score, SKIP_BELOW - 15) : row.score,
        reason: row.reason.trim().replace(/\s*[—–]\s*/g, ", "),
      };
      matched += 1;
    }
    return { status: matched ? "ready" : "fallback", ranks };
  } catch {
    return { status: "fallback", ranks: fallback };
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const store = globalThis as {
  __introRankInflight?: Map<string, Promise<void>>;
  __introRankCache?: Map<string, { value: IntroRanking; expiresAt: number }>;
};
const inflight = (store.__introRankInflight ??= new Map());
/**
 * Rankings are cached in memory (HMR-safe, fast path) and in `ScrapeCache`
 * under the same key, so a server restart reads them back instead of
 * re-ranking.
 */
const rankCache = (store.__introRankCache ??= new Map());

async function readStoredRanking(key: string): Promise<{ value: IntroRanking; expiresAt: number } | null> {
  try {
    const row = await db.scrapeCache.findUnique({ where: { key } });
    if (!row || row.expiresAt.getTime() <= Date.now()) return null;
    return { value: JSON.parse(row.value) as IntroRanking, expiresAt: row.expiresAt.getTime() };
  } catch {
    return null; // corrupt row or DB hiccup: re-rank
  }
}

async function storeRanking(creatorId: string, key: string, value: IntroRanking, expiresAt: number) {
  try {
    // Drop this creator's older rankings, then save the new one.
    await db.scrapeCache.deleteMany({
      where: { key: { startsWith: `intro-rank:${CACHE_VERSION}:${creatorId}:` }, NOT: { key } },
    });
    const data = { value: JSON.stringify(value), expiresAt: new Date(expiresAt) };
    await db.scrapeCache.upsert({ where: { key }, update: { ...data, createdAt: new Date() }, create: { key, ...data } });
  } catch {
    // best-effort: the in-memory copy still serves this process
  }
}

/**
 * The cached ranking for this creator's current intros, or `pending` while
 * one is computed in the background (call again to pick it up).
 */
export async function ensureRanking(creatorId: string, candidates: IntroCandidate[]): Promise<IntroRanking> {
  if (!candidates.length) return { status: "ready", ranks: {} };
  const ranked = [...candidates].sort((a, b) => quickScore(b) - quickScore(a)).slice(0, MAX_CANDIDATES);
  const profile = await db.creatorProfile.findUnique({
    where: { id: creatorId },
    select: { name: true, bio: true, niche: true, city: true, brandPlan: true },
  });
  const key = rankKey(creatorId, ranked, JSON.stringify(profile ?? {}));

  const hit = rankCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  if (hit) rankCache.delete(key);
  const stored = await readStoredRanking(key);
  if (stored) {
    rankCache.set(key, stored);
    return stored.value;
  }

  if (!inflight.has(creatorId)) {
    const run = (async () => {
      const creator = await creatorContext(creatorId);
      if (!creator) return;
      const result = await computeRanking(creator, ranked);
      // Cache model rankings for a week; a fallback only briefly, so it retries.
      const ttl = result.status === "ready" ? RANK_TTL_MS : 10 * 60 * 1000;
      // Drop this creator's older rankings so the map can't grow unbounded.
      for (const old of rankCache.keys()) if (old.startsWith(`intro-rank:${CACHE_VERSION}:${creatorId}:`)) rankCache.delete(old);
      const expiresAt = Date.now() + ttl;
      rankCache.set(key, { value: result, expiresAt });
      await storeRanking(creatorId, key, result, expiresAt);
    })()
      .catch((error: unknown) => {
        console.warn("[intro-rank] failed:", error instanceof Error ? error.message : error);
      })
      .finally(() => inflight.delete(creatorId));
    inflight.set(creatorId, run);
  }
  return { status: "pending", ranks: {} };
}
