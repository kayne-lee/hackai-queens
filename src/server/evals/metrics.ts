/**
 * Pure statistical consistency metrics and deterministic guardrail checks for
 * the multi-agent evaluation suite (`pnpm eval`).
 */

import { isClosing, RECOMMENDED_AT, SKIP_BELOW } from "~/server/intros/rank";
import type { BrandBrief } from "~/server/intros/brand-brief";
import type { PitchChannel } from "~/lib/pitch";
import { LINK_PLACEHOLDER, type PitchDraft } from "~/server/pitches/draft";

// ---------------------------------------------------------------------------
// Rank & set consistency metrics
// ---------------------------------------------------------------------------

/** Kendall's tau-b rank correlation (-1..1, handles ties). */
export function kendallTau(
  scoresA: Record<string, number>,
  scoresB: Record<string, number>,
  ids: string[],
): number {
  let concordant = 0;
  let discordant = 0;
  let tiesA = 0;
  let tiesB = 0;

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i] ?? "";
      const b = ids[j] ?? "";
      const da = Math.sign((scoresA[a] ?? 0) - (scoresA[b] ?? 0));
      const db = Math.sign((scoresB[a] ?? 0) - (scoresB[b] ?? 0));
      if (da === 0 && db === 0) {
        tiesA += 1;
        tiesB += 1;
      } else if (da === 0) {
        tiesA += 1;
      } else if (db === 0) {
        tiesB += 1;
      } else if (da === db) {
        concordant += 1;
      } else {
        discordant += 1;
      }
    }
  }

  const denom = Math.sqrt(
    (concordant + discordant + tiesA) * (concordant + discordant + tiesB),
  );
  if (denom === 0) {
    // Both rankings are completely flat (all tied); treat as full agreement.
    return 1;
  }
  return (concordant - discordant) / denom;
}

/** Average-tie rank vector for Spearman's rho. */
function averageRanks(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const ranks = new Array<number>(values.length).fill(0);
  let idx = 0;
  while (idx < indexed.length) {
    let end = idx;
    while (
      end + 1 < indexed.length &&
      indexed[end + 1]?.v === indexed[idx]?.v
    ) {
      end += 1;
    }
    const avgRank = (idx + end) / 2 + 1;
    for (let k = idx; k <= end; k++) {
      const entry = indexed[k];
      if (entry) ranks[entry.i] = avgRank;
    }
    idx = end + 1;
  }
  return ranks;
}

/** Spearman rank correlation (-1..1, handles ties cleanly). */
export function spearmanRho(
  scoresA: Record<string, number>,
  scoresB: Record<string, number>,
  ids: string[],
): number {
  if (ids.length < 2) return 1;
  const rA = averageRanks(ids.map((id) => scoresA[id] ?? 0));
  const rB = averageRanks(ids.map((id) => scoresB[id] ?? 0));
  const meanA = rA.reduce((s, x) => s + x, 0) / rA.length;
  const meanB = rB.reduce((s, x) => s + x, 0) / rB.length;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < rA.length; i++) {
    const da = (rA[i] ?? 0) - meanA;
    const db = (rB[i] ?? 0) - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom === 0 ? 1 : num / denom;
}

export function jaccard(a: Iterable<string>, b: Iterable<string>): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

export type PerItemConsistency = {
  id: string;
  label?: string;
  scores: number[];
  min: number;
  max: number;
  drift: number;
  consistentSkip: boolean;
  consistentRecommended: boolean;
};

export type ConsistencySummary = {
  runs: number;
  avgKendallTau: number;
  avgSpearmanRho: number;
  /** Fraction of items whose keep/skip verdict was identical across every run. */
  skipAgreement: number;
  /** Fraction of items whose #recommended badge was identical across every run. */
  recommendedAgreement: number;
  /** Average pairwise Jaccard overlap of kept items across runs. */
  keptSetJaccard: number;
  /** Average pairwise Jaccard overlap of top-3 kept items across runs. */
  top3Jaccard: number;
  avgScoreDrift: number;
  maxScoreDrift: number;
  perItem: PerItemConsistency[];
};

export function measureRankingConsistency(
  runs: Record<string, number>[],
  ids: string[],
  labels?: Record<string, string>,
): ConsistencySummary {
  if (runs.length < 2 || ids.length === 0) {
    return {
      runs: runs.length,
      avgKendallTau: 1,
      avgSpearmanRho: 1,
      skipAgreement: 1,
      recommendedAgreement: 1,
      keptSetJaccard: 1,
      top3Jaccard: 1,
      avgScoreDrift: 0,
      maxScoreDrift: 0,
      perItem: ids.map((id) => {
        const score = runs[0]?.[id] ?? 0;
        return {
          id,
          label: labels?.[id],
          scores: runs.length ? [score] : [],
          min: score,
          max: score,
          drift: 0,
          consistentSkip: true,
          consistentRecommended: true,
        };
      }),
    };
  }

  let tauSum = 0;
  let rhoSum = 0;
  let keptJaccardSum = 0;
  let top3JaccardSum = 0;
  let pairs = 0;

  const keptIds = (run: Record<string, number>) =>
    ids
      .filter((id) => (run[id] ?? 0) >= SKIP_BELOW)
      .sort((a, b) => (run[b] ?? 0) - (run[a] ?? 0) || a.localeCompare(b));

  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i] ?? {};
      const b = runs[j] ?? {};
      tauSum += kendallTau(a, b, ids);
      rhoSum += spearmanRho(a, b, ids);
      const keptA = keptIds(a);
      const keptB = keptIds(b);
      keptJaccardSum += jaccard(keptA, keptB);
      top3JaccardSum += jaccard(keptA.slice(0, 3), keptB.slice(0, 3));
      pairs += 1;
    }
  }

  const perItem: PerItemConsistency[] = ids.map((id) => {
    const scores = runs.map((r) => r[id] ?? 0);
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const skippedFlags = scores.map((s) => s < SKIP_BELOW);
    const recFlags = scores.map((s) => s >= RECOMMENDED_AT);
    return {
      id,
      label: labels?.[id],
      scores,
      min,
      max,
      drift: max - min,
      consistentSkip: skippedFlags.every((f) => f === skippedFlags[0]),
      consistentRecommended: recFlags.every((f) => f === recFlags[0]),
    };
  });

  const avgScoreDrift =
    perItem.reduce((s, item) => s + item.drift, 0) / perItem.length;
  const maxScoreDrift = Math.max(...perItem.map((item) => item.drift));
  const skipAgreement =
    perItem.filter((item) => item.consistentSkip).length / perItem.length;
  const recommendedAgreement =
    perItem.filter((item) => item.consistentRecommended).length /
    perItem.length;

  return {
    runs: runs.length,
    avgKendallTau: round3(tauSum / pairs),
    avgSpearmanRho: round3(rhoSum / pairs),
    skipAgreement: round3(skipAgreement),
    recommendedAgreement: round3(recommendedAgreement),
    keptSetJaccard: round3(keptJaccardSum / pairs),
    top3Jaccard: round3(top3JaccardSum / pairs),
    avgScoreDrift: round2(avgScoreDrift),
    maxScoreDrift: round2(maxScoreDrift),
    perItem,
  };
}

// ---------------------------------------------------------------------------
// Deterministic guardrail checks
// ---------------------------------------------------------------------------

export type CheckResult = {
  name: string;
  passed: boolean;
  detail?: string;
};

const EM_DASH_RE = /[\u2014\u2013]/;
const URL_RE = /https?:\/\/\S+|www\.\S+|\b\S+\.(?:com|ca|io|co)\b/i;
const FOLLOWER_OR_VIEW_RE =
  /\b\d+(?:\.\d+)?\s*[kKmM]?\s*(?:followers?|views?|likes?|subs(?:cribers)?)\b/i;
const RESEARCHED_RE = /\b(i researched you|i stalked your|i looked you up)\b/i;
const AI_CLICHE_RE =
  /\b(synergy|elevate your brand|boost engagement|maximize roi|unlock growth|game-?changer)\b/i;

export function wordCount(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function checkWarmIntroDraft(input: {
  message: string;
  hooks: string[];
  ai: boolean;
  creatorFirstName: string;
}): CheckResult[] {
  const words = wordCount(input.message);
  const lines = input.message.trim().split(/\n+/);
  const lastLine = (lines.at(-1) ?? "").trim().toLowerCase();
  const hasSignOff = lastLine === input.creatorFirstName.toLowerCase();

  return [
    { name: "ai_generated", passed: input.ai, detail: input.ai ? "model" : "fallback" },
    { name: "no_em_dash", passed: !EM_DASH_RE.test(input.message) },
    {
      name: "no_follower_or_view_counts",
      passed: !FOLLOWER_OR_VIEW_RE.test(input.message),
    },
    {
      name: "no_researched_you_phrase",
      passed: !RESEARCHED_RE.test(input.message),
    },
    {
      name: "no_corporate_cliches",
      passed: !AI_CLICHE_RE.test(input.message),
    },
    {
      name: "has_own_line_signoff",
      passed: hasSignOff,
      detail: `last line="${lines.at(-1) ?? ""}"`,
    },
    {
      name: "word_count_reasonable",
      passed: words >= 20 && words <= 140,
      detail: `${words} words`,
    },
    {
      name: "grounded_hooks_present",
      passed: input.hooks.length >= 1,
      detail: `${input.hooks.length} hooks`,
    },
  ];
}

const CHANNEL_BOUNDS: Record<PitchChannel, [number, number]> = {
  EMAIL: [55, 175],
  PHONE: [35, 105],
  TIKTOK: [25, 105],
};

export function checkColdPitchDraft(
  draft: PitchDraft,
  channel: PitchChannel,
): CheckResult[] {
  const linkCount = draft.message.split(LINK_PLACEHOLDER).length - 1;
  const words = wordCount(draft.message);
  const [minW, maxW] = CHANNEL_BOUNDS[channel];
  const hasRawUrl = URL_RE.test(draft.message.split(LINK_PLACEHOLDER).join(""));

  const linkPassed =
    channel === "PHONE" ? linkCount === 0 && !hasRawUrl : linkCount === 1;
  const subjectPassed =
    channel === "EMAIL"
      ? Boolean(draft.subject && draft.subject.trim().length > 0 && draft.subject.length <= 75)
      : draft.subject === null;

  return [
    { name: "ai_generated", passed: draft.ai, detail: draft.ai ? "model" : "fallback" },
    {
      name: "channel_link_policy",
      passed: linkPassed,
      detail:
        channel === "PHONE"
          ? `placeholders=${linkCount}, rawUrl=${hasRawUrl}`
          : `placeholders=${linkCount}`,
    },
    {
      name: "channel_subject_policy",
      passed: subjectPassed,
      detail: draft.subject ? `"${draft.subject}"` : "null",
    },
    {
      name: "channel_word_bounds",
      passed: words >= minW && words <= maxW,
      detail: `${words}w (expected ${minW}-${maxW})`,
    },
    { name: "no_em_dash", passed: !EM_DASH_RE.test(draft.message) },
    { name: "no_corporate_cliches", passed: !AI_CLICHE_RE.test(draft.message) },
  ];
}

export function checkBrandBrief(
  brief: BrandBrief,
  expectClosing: boolean,
): CheckResult[] {
  const words = wordCount(brief.summary);
  const detectedClosing = isClosing(brief);
  return [
    { name: "ai_generated", passed: brief.ai, detail: brief.ai ? "model" : "fallback" },
    {
      name: "under_word_cap",
      passed: words <= 55,
      detail: `${words} words`,
    },
    { name: "no_em_dash", passed: !EM_DASH_RE.test(brief.summary) },
    {
      name: "known_for_tags",
      passed: brief.knownFor.length >= 1 && brief.knownFor.length <= 4,
      detail: `${brief.knownFor.length} tags`,
    },
    {
      name: "closing_status_accuracy",
      passed: detectedClosing === expectClosing,
      detail: `expected=${expectClosing}, detected=${detectedClosing}`,
    },
  ];
}

export function checkVideoSelection(input: {
  picks: string[];
  validIds: Set<string>;
  brandMatchedIds: Set<string>;
}): CheckResult[] {
  const { picks, validIds, brandMatchedIds } = input;
  const unique = new Set(picks);
  const allValid = picks.every((id) => validIds.has(id));
  const hasBrandMention =
    brandMatchedIds.size === 0 || picks.some((id) => brandMatchedIds.has(id));
  return [
    {
      name: "zero_hallucinated_ids",
      passed: allValid,
      detail: `${picks.filter((id) => validIds.has(id)).length}/${picks.length} valid`,
    },
    {
      name: "count_in_range",
      passed: picks.length >= 4 && picks.length <= 6,
      detail: `${picks.length} clips`,
    },
    {
      name: "no_duplicate_clips",
      passed: unique.size === picks.length,
    },
    {
      name: "prioritizes_brand_match",
      passed: hasBrandMention,
      detail:
        brandMatchedIds.size > 0
          ? `matched ${picks.filter((id) => brandMatchedIds.has(id)).length}/${brandMatchedIds.size}`
          : "no direct brand videos",
    },
  ];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
