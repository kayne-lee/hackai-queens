import { createHash } from "node:crypto";

import { z } from "zod";

import { extractJson, parseStringArray } from "~/lib/json";
import { db } from "~/server/db";
import {
  tiktokProfileFeed,
  type TikTokProfileFeed,
} from "~/server/discovery/scrapecreators";
import { brandBrief, type BrandBrief } from "~/server/intros/brand-brief";
import {
  businessContext,
  creatorContext,
  findCommonGround,
  type CreatorContext,
} from "~/server/intros/draft";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * Consistent, rubric-grounded curation of warm intros: which person in your
 * circle is the best path to which brand, for *you*.
 *
 * Why rubric + consensus instead of free-form 0-100 LLM scoring:
 *   Asking a model to invent an unconstrained 0-100 score across a list causes
 *   run-to-run jitter (scores drift 5-15 pts, reordering ties and flipping
 *   #recommended / skip cutoffs). Instead:
 *   1. Candidates are sorted canonically by id before prompting (no order bias).
 *   2. The model outputs ONLY discrete anchored rubric labels for the semantic
 *      judgments (`contentSimilarity`, `brandFit`, `brandStatus`, `skip`).
 *   3. `DEFAULT_CONSENSUS_RUNS` (3) parallel passes vote by majority on each
 *      discrete label, smoothing out borderline sampling noise.
 *   4. Deterministic TypeScript math combines the consensus rubric with exact
 *      objective signals (paid/gifted, recency bracket, mutual vs follower,
 *      common ground, hard-skip rules) into a repeatable 0-100 score.
 */

const RANK_TIMEOUT_MS = 90_000;
const RANK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CANDIDATES = 30;
const CACHE_VERSION = "v5";

/** Number of parallel rubric passes combined via majority vote by default. */
export const DEFAULT_CONSENSUS_RUNS = 3;

/** Below this the ranker is saying "skip it" (closed, closing, no fit): hidden. */
export const SKIP_BELOW = 25;
/** At or above this an intro gets the #recommended sticker. */
export const RECOMMENDED_AT = 60;

export type RubricLevel = "high" | "medium" | "low";
export type BrandStatus = "open" | "uncertain" | "closing";
export type RecencyBracket = "recent" | "moderate" | "old" | "unknown";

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

export type IntroRubric = {
  contentSimilarity: RubricLevel;
  brandFit: RubricLevel;
  brandStatus: BrandStatus;
  dealPoints: number;
  relationshipPoints: number;
  commonGroundPoints: number;
  consensusRuns: number;
  /** Average fraction (0..1) of consensus passes agreeing with the final labels. */
  agreement: number;
};

export type IntroRank = {
  score: number;
  reason: string;
  rubric?: IntroRubric;
};

export type IntroRanking = {
  status: "ready" | "pending" | "fallback";
  ranks: Record<string, IntroRank>;
};

const clean = (handle: string) => handle.replace(/^@/, "").trim().toLowerCase();

function rankKey(
  creatorId: string,
  candidates: IntroCandidate[],
  creatorStamp: string,
): string {
  // creatorStamp is the profile text the ranker reads, so stat refreshes and
  // other profile writes don't trigger a re-rank.
  const hash = createHash("sha1")
    .update([creatorStamp, ...candidates.map((c) => c.id).sort()].join("|"))
    .digest("hex")
    .slice(0, 16);
  return `intro-rank:${CACHE_VERSION}:${creatorId}:${hash}`;
}

const CLOSING_RE =
  /\b(permanently closed|temporarily closed|currently closed|closed while|preparing to reopen|is closing|announced (?:it is|it's) closing|closing (?:its|their) doors|auctioning (?:its|their) equipment|has closed|now closed|closed for good|shuttered|out of business)\b/i;

export function isClosing(brief: BrandBrief | null): boolean {
  return Boolean(brief?.summary && CLOSING_RE.test(brief.summary));
}

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------

export type ResearchedIntro = {
  candidate: IntroCandidate;
  feed: TikTokProfileFeed | null;
  brief: BrandBrief | null;
  common: string[];
  postCaption: string | null;
};

export async function researchIntroCandidates(
  creator: CreatorContext,
  candidates: IntroCandidate[],
): Promise<ResearchedIntro[]> {
  // People and brands repeat across intros; fetch each once.
  const people = [...new Set(candidates.map((c) => clean(c.personHandle)))].sort();
  const brands = [
    ...new Set(
      candidates
        .map((c) => c.localBusinessId)
        .filter((id): id is string => Boolean(id)),
    ),
  ].sort();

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

  // Canonical sort by id so prompt order is 100% deterministic across runs.
  const ordered = [...candidates].sort((a, b) => a.id.localeCompare(b.id));
  const out: ResearchedIntro[] = [];
  for (const candidate of ordered) {
    const person = clean(candidate.personHandle);
    const feed = feeds.get(person) ?? null;
    const business = await businessContext(person, {
      localBusinessId: candidate.localBusinessId ?? undefined,
      businessHandle: candidate.businessHandle,
    });
    out.push({
      candidate,
      feed,
      brief: candidate.localBusinessId
        ? (briefs.get(candidate.localBusinessId) ?? null)
        : null,
      common: findCommonGround(creator, feed, business),
      postCaption: business.posts[0]?.caption ?? null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Deterministic signals + rubric math
// ---------------------------------------------------------------------------

function monthsAgo(iso: string | null): number | null {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time)
    ? null
    : (Date.now() - time) / (30 * 24 * 60 * 60 * 1000);
}

/** Discrete recency bracket so day-to-day age drift doesn't perturb prompts or scores. */
export function recencyBracket(iso: string | null): RecencyBracket {
  const age = monthsAgo(iso);
  if (age === null) return "unknown";
  if (age < 3) return "recent";
  if (age < 12) return "moderate";
  return "old";
}

const RECENCY_LABEL: Record<RecencyBracket, string> = {
  recent: "under 3 months ago",
  moderate: "3-12 months ago",
  old: "over a year ago",
  unknown: "date unknown",
};

/** Cheap score from what we already know, no fetching. */
export function quickScore(candidate: IntroCandidate): number {
  let score = 40;
  if (candidate.relation === "MUTUAL") score += 15;
  if (candidate.stage === "ACTIVE") score += 10;
  if (candidate.sponsored) score += 10;
  const bracket = recencyBracket(candidate.postedAt);
  if (bracket === "recent") score += 10;
  else if (bracket === "moderate") score += 5;
  return score;
}

/** Deterministic tie-broken pre-sort before slicing top candidates. */
export function sortCandidatesCanonically(
  candidates: IntroCandidate[],
): IntroCandidate[] {
  return [...candidates].sort(
    (a, b) => quickScore(b) - quickScore(a) || a.id.localeCompare(b.id),
  );
}

/** A reason that is really a verdict against the intro. */
export const MISMATCH_RE =
  /\b(off|outside|not) (your|the creator's) (niche|lane|style|content)|\bdifferent (niche|content|audience)|\bbut (a |an |their )?[\w-]+ (niche|content|account)\b|\bno (real )?(fit|overlap)\b|\bwrong city\b|\bdifferent city\b/i;

function researchedScore(item: ResearchedIntro): IntroRank {
  let score = quickScore(item.candidate) + Math.min(item.common.length, 3) * 8;
  const closing = isClosing(item.brief);
  if (closing) score = 0;
  const reason = closing
    ? `${item.candidate.businessName} looks like it's closing`
    : (item.common[0] ??
      (item.candidate.sponsored
        ? "They had a paid collab there"
        : "They've posted for this brand"));
  return { score: Math.max(0, Math.min(100, score)), reason };
}

export type RubricVerdict = {
  id: string;
  contentSimilarity: RubricLevel;
  brandFit: RubricLevel;
  brandStatus: BrandStatus;
  skip: boolean;
  reason: string;
};

const SIMILARITY_POINTS: Record<RubricLevel, number> = {
  high: 40,
  medium: 22,
  low: 0,
};

const BRAND_FIT_POINTS: Record<RubricLevel, number> = {
  high: 30,
  medium: 16,
  low: 0,
};

const RECENCY_POINTS: Record<RecencyBracket, number> = {
  recent: 6,
  moderate: 3,
  old: 0,
  unknown: 0,
};

/**
 * Compute a deterministic 0-100 score from discrete semantic rubric labels
 * plus objective deal, relationship, and common-ground signals.
 */
export function scoreFromRubric(
  item: ResearchedIntro,
  verdict: Omit<RubricVerdict, "id">,
  meta: { consensusRuns: number; agreement: number } = {
    consensusRuns: 1,
    agreement: 1,
  },
): IntroRank {
  const cleanReason = verdict.reason.trim().replace(/\s*[—–]\s*/g, ", ");
  const closing =
    isClosing(item.brief) || verdict.brandStatus === "closing";
  const effectiveStatus: BrandStatus = closing
    ? "closing"
    : verdict.brandStatus;

  const dealPoints =
    (item.candidate.sponsored ? 8 : 0) +
    (item.candidate.stage === "ACTIVE" ? 4 : 0) +
    RECENCY_POINTS[recencyBracket(item.candidate.postedAt)];
  const relationshipPoints = item.candidate.relation === "MUTUAL" ? 8 : 2;
  const commonGroundPoints = Math.min(item.common.length, 2) * 2;

  const rubric: IntroRubric = {
    contentSimilarity: verdict.contentSimilarity,
    brandFit: verdict.brandFit,
    brandStatus: effectiveStatus,
    dealPoints,
    relationshipPoints,
    commonGroundPoints,
    consensusRuns: meta.consensusRuns,
    agreement: Number(meta.agreement.toFixed(2)),
  };

  if (closing) {
    return {
      score: 0,
      reason: cleanReason || `${item.candidate.businessName} appears closed`,
      rubric,
    };
  }

  const hardSkip =
    verdict.skip ||
    verdict.contentSimilarity === "low" ||
    verdict.brandFit === "low" ||
    MISMATCH_RE.test(cleanReason);

  if (hardSkip) {
    return {
      score: 10,
      reason: cleanReason,
      rubric,
    };
  }

  const statusPenalty = effectiveStatus === "uncertain" ? -10 : 0;
  const raw =
    SIMILARITY_POINTS[verdict.contentSimilarity] +
    BRAND_FIT_POINTS[verdict.brandFit] +
    dealPoints +
    relationshipPoints +
    commonGroundPoints +
    statusPenalty;

  return {
    score: Math.max(SKIP_BELOW, Math.min(100, raw)),
    reason: cleanReason,
    rubric,
  };
}

// ---------------------------------------------------------------------------
// Consensus aggregation across parallel rubric passes
// ---------------------------------------------------------------------------

const LEVEL_ORDER: Record<RubricLevel, number> = { low: 0, medium: 1, high: 2 };
const LEVEL_FROM_ORDER: RubricLevel[] = ["low", "medium", "high"];

function voteLevel(values: RubricLevel[]): {
  winner: RubricLevel;
  agreement: number;
} {
  const counts: Record<RubricLevel, number> = { low: 0, medium: 0, high: 0 };
  for (const v of values) counts[v] += 1;
  const max = Math.max(counts.low, counts.medium, counts.high);
  const leaders = (["low", "medium", "high"] as const).filter(
    (lvl) => counts[lvl] === max,
  );
  if (leaders.length === 1 && leaders[0]) {
    return { winner: leaders[0], agreement: max / values.length };
  }
  // Tie-break deterministically via the lower median (conservative against false positives).
  const sorted = [...values]
    .map((v) => LEVEL_ORDER[v])
    .sort((a, b) => a - b);
  const medianIdx = sorted[Math.floor((sorted.length - 1) / 2)] ?? 1;
  const winner = LEVEL_FROM_ORDER[medianIdx] ?? "medium";
  return { winner, agreement: counts[winner] / values.length };
}

function voteBrandStatus(values: BrandStatus[]): {
  winner: BrandStatus;
  agreement: number;
} {
  const counts: Record<BrandStatus, number> = {
    open: 0,
    uncertain: 0,
    closing: 0,
  };
  for (const v of values) counts[v] += 1;
  // Safety-first: if a majority or tie says closing, treat as closing.
  const max = Math.max(counts.open, counts.uncertain, counts.closing);
  let winner: BrandStatus = "open";
  if (counts.closing === max) winner = "closing";
  else if (counts.uncertain === max) winner = "uncertain";
  else winner = "open";
  return { winner, agreement: counts[winner] / values.length };
}

function voteBoolean(values: boolean[]): {
  winner: boolean;
  agreement: number;
} {
  const trues = values.filter(Boolean).length;
  const falses = values.length - trues;
  // Conservative tie-break: skip wins ties so borderline off-niche noise doesn't leak.
  const winner = trues >= falses;
  return {
    winner,
    agreement: (winner ? trues : falses) / values.length,
  };
}

/** Combine multiple rubric passes for a single candidate via majority vote. */
export function mergeRubricVerdicts(
  verdicts: RubricVerdict[],
): { verdict: RubricVerdict; agreement: number } {
  const first = verdicts[0];
  if (!first) {
    throw new Error("mergeRubricVerdicts requires at least one verdict");
  }
  if (verdicts.length === 1) {
    return { verdict: first, agreement: 1 };
  }

  const sim = voteLevel(verdicts.map((v) => v.contentSimilarity));
  const fit = voteLevel(verdicts.map((v) => v.brandFit));
  const status = voteBrandStatus(verdicts.map((v) => v.brandStatus));
  const skip = voteBoolean(verdicts.map((v) => v.skip));

  // Pick the reason from the pass that best matches the consensus labels.
  let best = first;
  let bestMatches = -1;
  for (const v of verdicts) {
    let matches = 0;
    if (v.contentSimilarity === sim.winner) matches += 2;
    if (v.brandFit === fit.winner) matches += 2;
    if (v.brandStatus === status.winner) matches += 1;
    if (v.skip === skip.winner) matches += 1;
    if (
      matches > bestMatches ||
      (matches === bestMatches &&
        v.reason.length > 0 &&
        v.reason.length < best.reason.length)
    ) {
      bestMatches = matches;
      best = v;
    }
  }

  const agreement =
    (sim.agreement + fit.agreement + status.agreement + skip.agreement) / 4;

  return {
    verdict: {
      id: first.id,
      contentSimilarity: sim.winner,
      brandFit: fit.winner,
      brandStatus: status.winner,
      skip: skip.winner,
      reason: best.reason,
    },
    agreement,
  };
}

// ---------------------------------------------------------------------------
// Model rubric prompt
// ---------------------------------------------------------------------------

const rubricRowSchema = z.object({
  id: z.string(),
  contentSimilarity: z.enum(["high", "medium", "low"]),
  brandFit: z.enum(["high", "medium", "low"]),
  brandStatus: z.enum(["open", "uncertain", "closing"]).default("open"),
  skip: z.boolean().default(false),
  reason: z.string().max(120),
});

const rankSchema = z.object({
  ranked: z.array(rubricRowSchema).min(1),
});

function describeCreator(creator: CreatorContext): string {
  return [
    `Name: ${creator.name ?? creator.username}`,
    creator.city && `City: ${creator.city.name}, ${creator.city.region}`,
    parseStringArray(creator.niche).length &&
      `Niche: ${parseStringArray(creator.niche).join(", ")}`,
    creator.bio && `Bio: ${creator.bio.replace(/\s+/g, " ").slice(0, 200)}`,
    creator.brandPlan &&
      `Direction: ${creator.brandPlan.replace(/\s+/g, " ").slice(0, 400)}`,
    creator.captions.length &&
      `Recent videos: ${creator.captions
        .slice(0, 8)
        .map((c) => `"${c.replace(/\s+/g, " ").slice(0, 80)}"`)
        .join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function describeCandidate(item: ResearchedIntro): string {
  const { candidate, feed, brief, common, postCaption } = item;
  const recency = RECENCY_LABEL[recencyBracket(candidate.postedAt)];
  return [
    `id: ${candidate.id}`,
    `Person: @${clean(candidate.personHandle)} (${candidate.relation === "MUTUAL" ? "mutual" : "follows the creator"})`,
    feed?.bio && `  Bio: ${feed.bio.replace(/\s+/g, " ").slice(0, 160)}`,
    feed?.videos.length &&
      `  Their recent videos: ${feed.videos
        .slice(0, 5)
        .map((v) => `"${v.caption.replace(/\s+/g, " ").slice(0, 70)}"`)
        .join("; ")}`,
    `Brand: ${candidate.businessName}${brief?.ai ? `: ${brief.summary}` : ""}`,
    brief?.knownFor.length && `  Known for: ${brief.knownFor.join(", ")}`,
    `Deal: ${candidate.sponsored ? "paid/gifted post" : "organic post"}, ${recency}${postCaption ? `, caption "${postCaption.replace(/\s+/g, " ").slice(0, 120)}"` : ""}`,
    common.length && `  Common ground: ${common.join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildRubricPrompt(
  creator: CreatorContext,
  items: ResearchedIntro[],
): string {
  return `You are evaluating warm-intro opportunities for a UGC creator using a strict, repeatable rubric. Each candidate is someone in the creator's circle who posted about a local brand; the creator could ask them for an intro.

Score EVERY candidate independently on these exact discrete rubric dimensions (do NOT invent a 0-100 number; the app computes the numeric score from your rubric):

1. "contentSimilarity" ("high" | "medium" | "low"):
   - "high": Same core content lane and audience as the creator (e.g. same university/campus lifestyle, GRWM, local lifestyle/food vlogs, same format and tone).
   - "medium": Meaningful real overlap (e.g. same city/university student scene or adjacent lifestyle/food content, though not identical format).
   - "low": Different niche, topic, or audience (e.g. pure book/literature review, pure comedy/music, unrelated niche, or thin/unmatched content). Any "low" is skipped regardless of the brand.

2. "brandFit" ("high" | "medium" | "low"):
   - "high": Brand is in the creator's city AND strongly fits their vibe, audience, and content direction (cafes, brunch, donuts, student-friendly dining, lifestyle spots they'd genuinely post).
   - "medium": Brand is in the creator's city and plausible for them, though not a bullseye.
   - "low": Brand is in a different city than the creator, clearly off-brand, or contradicts their direction. Any "low" is skipped.

3. "brandStatus" ("open" | "uncertain" | "closing"):
   - "open": Operating normally according to the brief.
   - "uncertain": Brief is missing or unclear about whether it still operates.
   - "closing": Brief says it is closed, currently closed, temporarily closed, preparing to reopen, announced it is closing, or auctioning equipment. Always mark "skip": true.

4. "skip" (boolean):
   - true if contentSimilarity is "low", brandFit is "low", brandStatus is "closing", or the intro isn't worth pursuing.
   - false otherwise.

5. "reason" (string, under 10 words):
   - Concrete, addressed to the creator, no em dashes, refer to the person as "they" (never he/she).
   - Examples: "Both post Queen's campus life and local spots", "Shared Kingston student lifestyle, strong cafe fit".
   - If skip is false, NEVER write a reason arguing against the intro (no "off your niche", "different niche").

Reply with ONLY JSON: {"ranked": [{"id": string, "contentSimilarity": "high" | "medium" | "low", "brandFit": "high" | "medium" | "low", "brandStatus": "open" | "uncertain" | "closing", "skip": boolean, "reason": string}]} containing every id once, in the same id order as given.

Creator:
${describeCreator(creator)}

Intros:
${items.map(describeCandidate).join("\n\n")}`;
}

async function runSingleRubricPass(
  prompt: string,
): Promise<Map<string, RubricVerdict> | null> {
  try {
    const text = await runAgentPrompt(prompt, RANK_TIMEOUT_MS);
    const parsed = extractJson(text, rankSchema);
    if (!parsed) return null;
    const map = new Map<string, RubricVerdict>();
    for (const row of parsed.ranked) {
      map.set(row.id, {
        id: row.id,
        contentSimilarity: row.contentSimilarity,
        brandFit: row.brandFit,
        brandStatus: row.brandStatus ?? "open",
        skip: row.skip ?? false,
        reason: row.reason,
      });
    }
    return map;
  } catch {
    return null;
  }
}

export type ComputeRankingOptions = {
  /** Number of parallel rubric passes combined via majority vote (default 3). */
  runs?: number;
  /** Pre-fetched research items (used by evals to skip repeat I/O). */
  researched?: ResearchedIntro[];
};

/**
 * Uncached ranking computation (exported for offline consistency evals).
 */
export async function computeRankingUncached(
  creator: CreatorContext,
  candidates: IntroCandidate[],
  options: ComputeRankingOptions = {},
): Promise<IntroRanking> {
  const items =
    options.researched ?? (await researchIntroCandidates(creator, candidates));
  const fallback: Record<string, IntroRank> = Object.fromEntries(
    items.map((i) => [i.candidate.id, researchedScore(i)]),
  );
  if (!items.length) return { status: "ready", ranks: {} };

  const runs = Math.max(1, Math.min(5, options.runs ?? DEFAULT_CONSENSUS_RUNS));
  const prompt = buildRubricPrompt(creator, items);

  const settled = await Promise.all(
    Array.from({ length: runs }, () => runSingleRubricPass(prompt)),
  );
  const passes = settled.filter(
    (pass): pass is Map<string, RubricVerdict> => pass !== null && pass.size > 0,
  );
  if (!passes.length) return { status: "fallback", ranks: fallback };

  const ranks: Record<string, IntroRank> = { ...fallback };
  let matched = 0;

  for (const item of items) {
    const id = item.candidate.id;
    const verdicts = passes
      .map((pass) => pass.get(id))
      .filter((v): v is RubricVerdict => Boolean(v));
    if (!verdicts.length) continue;

    const { verdict, agreement } = mergeRubricVerdicts(verdicts);
    ranks[id] = scoreFromRubric(item, verdict, {
      consensusRuns: verdicts.length,
      agreement,
    });
    matched += 1;
  }

  return { status: matched ? "ready" : "fallback", ranks };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const store = globalThis as unknown as {
  __introRankInflight?: Map<string, Promise<void>>;
  __introRankCache?: Map<string, { value: IntroRanking; expiresAt: number }>;
};
const inflight: Map<string, Promise<void>> = (store.__introRankInflight ??=
  new Map<string, Promise<void>>());
/**
 * Rankings are cached in memory (HMR-safe, fast path) and in `ScrapeCache`
 * under the same key, so a server restart reads them back instead of
 * re-ranking.
 */
const rankCache: Map<string, { value: IntroRanking; expiresAt: number }> =
  (store.__introRankCache ??= new Map<
    string,
    { value: IntroRanking; expiresAt: number }
  >());

async function readStoredRanking(
  key: string,
): Promise<{ value: IntroRanking; expiresAt: number } | null> {
  try {
    const row = await db.scrapeCache.findUnique({ where: { key } });
    if (!row || row.expiresAt.getTime() <= Date.now()) return null;
    return {
      value: JSON.parse(row.value) as IntroRanking,
      expiresAt: row.expiresAt.getTime(),
    };
  } catch {
    return null; // corrupt row or DB hiccup: re-rank
  }
}

async function storeRanking(
  creatorId: string,
  key: string,
  value: IntroRanking,
  expiresAt: number,
) {
  try {
    // Drop this creator's older rankings, then save the new one.
    await db.scrapeCache.deleteMany({
      where: {
        key: { startsWith: `intro-rank:${CACHE_VERSION}:${creatorId}:` },
        NOT: { key },
      },
    });
    const data = {
      value: JSON.stringify(value),
      expiresAt: new Date(expiresAt),
    };
    await db.scrapeCache.upsert({
      where: { key },
      update: { ...data, createdAt: new Date() },
      create: { key, ...data },
    });
  } catch {
    // best-effort: the in-memory copy still serves this process
  }
}

/**
 * The cached ranking for this creator's current intros, or `pending` while
 * one is computed in the background (call again to pick it up).
 */
export async function ensureRanking(
  creatorId: string,
  candidates: IntroCandidate[],
): Promise<IntroRanking> {
  if (!candidates.length) return { status: "ready", ranks: {} };
  const ranked = sortCandidatesCanonically(candidates).slice(0, MAX_CANDIDATES);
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
      const result = await computeRankingUncached(creator, ranked);
      // Cache model rankings for a week; a fallback only briefly, so it retries.
      const ttl = result.status === "ready" ? RANK_TTL_MS : 10 * 60 * 1000;
      // Drop this creator's older rankings so the map can't grow unbounded.
      for (const old of rankCache.keys()) {
        if (old.startsWith(`intro-rank:${CACHE_VERSION}:${creatorId}:`)) {
          rankCache.delete(old);
        }
      }
      const expiresAt = Date.now() + ttl;
      rankCache.set(key, { value: result, expiresAt });
      await storeRanking(creatorId, key, result, expiresAt);
    })()
      .catch((error: unknown) => {
        console.warn(
          "[intro-rank] failed:",
          error instanceof Error ? error.message : error,
        );
      })
      .finally(() => inflight.delete(creatorId));
    inflight.set(creatorId, run);
  }
  return { status: "pending", ranks: {} };
}
