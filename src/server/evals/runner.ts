/**
 * Multi-agent evaluation & ranking consistency runner (`pnpm eval`).
 *
 * Runs strictly read-only against the committed `@naveini` + Kingston snapshots
 * (zero database writes) and measures:
 *   1. Unit invariants (rubric math, consensus voting, closing detection, tau math)
 *   2. Intro Ranker consistency across N independent runs (Kendall's tau,
 *      Spearman's rho, skip/recommended agreement, score drift, closing-brand
 *      suppression) — plus optional head-to-head comparison vs legacy v4 ranker
 *   3. UGC Creator Classifier precision / recall / F1 on labeled Kingston handles
 *   4. Brand Brief quality & closing-signal detection
 *   5. Warm Intro Writer guardrails + LLM-as-a-Judge
 *   6. Cold Pitch Writer across EMAIL / PHONE / TIKTOK + LLM-as-a-Judge
 *   7. Tailored Portfolio Video Selector validity + multi-run overlap stability
 */

import { parseStringArray, parseUgcEvidence } from "~/lib/json";
import type { PitchChannel } from "~/lib/pitch";
import { businessMatchScore } from "~/lib/portfolio-recommend";
import { db } from "~/server/db";
import { getCity } from "~/server/discovery/cities";
import { classifyCreators, type UgcCandidate } from "~/server/discovery/ugc";
import { judgeDraft, type DraftJudgeScore } from "~/server/evals/judge";
import { runLegacyHolisticRank } from "~/server/evals/legacy-ranker";
import {
  checkBrandBrief,
  checkColdPitchDraft,
  checkVideoSelection,
  checkWarmIntroDraft,
  jaccard,
  kendallTau,
  measureRankingConsistency,
  type CheckResult,
  type ConsistencySummary,
} from "~/server/evals/metrics";
import { cachedBrandBriefs } from "~/server/intros/brand-brief";
import { creatorContext, draftWarmIntro } from "~/server/intros/draft";
import {
  computeRankingUncached,
  DEFAULT_CONSENSUS_RUNS,
  isClosing,
  mergeRubricVerdicts,
  MISMATCH_RE,
  RECOMMENDED_AT,
  researchIntroCandidates,
  scoreFromRubric,
  SKIP_BELOW,
  sortCandidatesCanonically,
  type IntroCandidate,
  type ResearchedIntro,
  type RubricVerdict,
} from "~/server/intros/rank";
import { draftCreator } from "~/server/pitches";
import { draftPitch } from "~/server/pitches/draft";
import { selectPitchVideos } from "~/server/pitches/select-videos";

export type EvalSuiteName =
  | "all"
  | "unit"
  | "ranking"
  | "ugc"
  | "brief"
  | "intro"
  | "pitch"
  | "videos";

export type EvalOptions = {
  suite?: EvalSuiteName;
  /** Independent ranking runs for consistency measurement (default 3). */
  runs?: number;
  /** Internal consensus passes per ranker invocation (default 3). */
  consensusRuns?: number;
  /** Compare against legacy v4 holistic 0-100 ranker (default true). */
  compareLegacy?: boolean;
  /** Run LLM-as-a-Judge on warm intros and cold pitches (default true). */
  useJudge?: boolean;
  /** Progress log callback. */
  log?: (line: string) => void;
};

export type UnitSuiteResult = {
  passed: number;
  total: number;
  checks: CheckResult[];
};

export type RankingSuiteResult = {
  creator: string;
  candidateCount: number;
  consensusRunsPerEval: number;
  evalRuns: number;
  avgLatencyMs: number;
  fallbackCount: number;
  consistency: ConsistencySummary;
  closingSuppressedRate: number;
  closingBusinessesChecked: string[];
  reasonHygieneRate: number;
  legacyComparison?: {
    evalRuns: number;
    avgLatencyMs: number;
    consistency: ConsistencySummary;
    delta: {
      kendallTau: number;
      spearmanRho: number;
      skipAgreement: number;
      recommendedAgreement: number;
      top3Jaccard: number;
      maxScoreDrift: number;
      avgScoreDrift: number;
    };
  };
};

export type UgcSuiteResult = {
  method: "llm" | "heuristic";
  latencyMs: number;
  total: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
  falsePositives: string[];
  falseNegatives: string[];
};

export type BriefCaseResult = {
  businessName: string;
  expectClosing: boolean;
  checks: CheckResult[];
  passed: boolean;
};

export type BriefSuiteResult = {
  passed: number;
  total: number;
  cases: BriefCaseResult[];
};

export type IntroDraftCaseResult = {
  businessName: string;
  personHandle: string;
  latencyMs: number;
  checks: CheckResult[];
  passed: boolean;
  judge: DraftJudgeScore | null;
};

export type IntroDraftSuiteResult = {
  passed: number;
  total: number;
  cases: IntroDraftCaseResult[];
};

export type PitchCaseResult = {
  businessName: string;
  channel: PitchChannel;
  offer: "GIFTED" | "PAID" | "OPEN";
  latencyMs: number;
  checks: CheckResult[];
  passed: boolean;
  judge: DraftJudgeScore | null;
};

export type PitchSuiteResult = {
  passed: number;
  total: number;
  cases: PitchCaseResult[];
};

export type VideoSuiteResult = {
  businessName: string;
  runs: number;
  avgLatencyMs: number;
  runOverlapJaccard: number;
  checks: CheckResult[];
  passed: boolean;
  picksPerRun: string[][];
};

export type EvalReport = {
  generatedAt: string;
  model: string;
  suite: EvalSuiteName;
  durationMs: number;
  criticalFailures: string[];
  unit?: UnitSuiteResult;
  ranking?: RankingSuiteResult;
  ugc?: UgcSuiteResult;
  brief?: BriefSuiteResult;
  intro?: IntroDraftSuiteResult;
  pitch?: PitchSuiteResult;
  videos?: VideoSuiteResult;
};

const normalize = (h: string) => h.replace(/^@/, "").trim().toLowerCase();

// ---------------------------------------------------------------------------
// Suite 1: Deterministic unit invariants (instant, offline)
// ---------------------------------------------------------------------------

export function runUnitSuite(): UnitSuiteResult {
  const checks: CheckResult[] = [];

  // 1. Closing detection covers all real Kingston closure phrasings
  const closingSamples = [
    "It has announced it is closing and is auctioning its equipment.",
    "It is currently closed while preparing to reopen.",
    "This cafe is temporarily closed for renovations.",
    "The bakery permanently closed last month.",
  ];
  const openSamples = [
    "Open daily 8am to 4pm serving specialty coffee and pastries.",
    "Walk-in only, downtown Kingston brunch spot.",
  ];
  const closingAllCaught = closingSamples.every((s) =>
    isClosing({ summary: s, knownFor: [], ai: true }),
  );
  const openNoneFlagged = openSamples.every(
    (s) => !isClosing({ summary: s, knownFor: [], ai: true }),
  );
  checks.push({
    name: "closing_regex_catches_real_closures",
    passed: closingAllCaught && openNoneFlagged,
    detail: `closing=${closingAllCaught}, open=${openNoneFlagged}`,
  });

  // 2. Rubric math determinism & exact bounds
  const baseCandidate: IntroCandidate = {
    id: "cand-1",
    personHandle: "alice",
    relation: "FOLLOWER",
    businessHandle: "atomica",
    localBusinessId: "biz-1",
    businessName: "Atomica",
    stage: "ACTIVE",
    postedAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    sponsored: true,
  };
  const openItem: ResearchedIntro = {
    candidate: baseCandidate,
    feed: null,
    brief: { summary: "Downtown Kingston Italian restaurant.", knownFor: ["Pizza"], ai: true },
    common: ["Both post about Kingston"],
    postCaption: "Atomica dinner",
  };
  const highVerdict: Omit<RubricVerdict, "id"> = {
    contentSimilarity: "high",
    brandFit: "high",
    brandStatus: "open",
    skip: false,
    reason: "Both post Queen's campus lifestyle",
  };
  const score1 = scoreFromRubric(openItem, highVerdict);
  const score2 = scoreFromRubric(openItem, highVerdict);
  checks.push({
    name: "rubric_score_100pct_deterministic",
    passed: score1.score === score2.score && score1.score >= RECOMMENDED_AT,
    detail: `score=${score1.score}`,
  });

  // 3. Hard-skip overrides: low similarity or closing brief MUST be < SKIP_BELOW
  const lowSim = scoreFromRubric(openItem, {
    ...highVerdict,
    contentSimilarity: "low",
    skip: false,
  });
  const closedItem: ResearchedIntro = {
    ...openItem,
    brief: {
      summary: "It is currently closed while preparing to reopen.",
      knownFor: ["Sushi"],
      ai: true,
    },
  };
  const closedScore = scoreFromRubric(closedItem, highVerdict);
  const mismatchReason = scoreFromRubric(openItem, {
    ...highVerdict,
    reason: "Great spot, but different niche from yours",
  });
  checks.push({
    name: "hard_skips_always_below_cutoff",
    passed:
      lowSim.score < SKIP_BELOW &&
      closedScore.score < SKIP_BELOW &&
      mismatchReason.score < SKIP_BELOW &&
      MISMATCH_RE.test("Great spot, but different niche from yours"),
    detail: `lowSim=${lowSim.score}, closed=${closedScore.score}, mismatch=${mismatchReason.score}`,
  });

  // 4. Majority vote consensus smooths out 1 noisy pass out of 3
  const merged = mergeRubricVerdicts([
    { id: "c1", contentSimilarity: "high", brandFit: "high", brandStatus: "open", skip: false, reason: "Same campus vibe" },
    { id: "c1", contentSimilarity: "high", brandFit: "high", brandStatus: "open", skip: false, reason: "Both post Kingston food" },
    { id: "c1", contentSimilarity: "medium", brandFit: "medium", brandStatus: "open", skip: true, reason: "Some overlap" },
  ]);
  checks.push({
    name: "consensus_majority_filters_single_noisy_pass",
    passed:
      merged.verdict.contentSimilarity === "high" &&
      merged.verdict.brandFit === "high" &&
      merged.verdict.skip === false &&
      merged.agreement > 0.7,
    detail: `winner=${merged.verdict.contentSimilarity}/${merged.verdict.brandFit}, agreement=${merged.agreement.toFixed(2)}`,
  });

  // 5. Canonical candidate ordering is invariant to input permutation
  const cA: IntroCandidate = { ...baseCandidate, id: "aaa", sponsored: false };
  const cB: IntroCandidate = { ...baseCandidate, id: "bbb", sponsored: false };
  const sorted1 = sortCandidatesCanonically([cB, cA]).map((c) => c.id);
  const sorted2 = sortCandidatesCanonically([cA, cB]).map((c) => c.id);
  checks.push({
    name: "canonical_sort_order_invariant",
    passed: sorted1.join(",") === sorted2.join(","),
    detail: sorted1.join(" -> "),
  });

  // 6. Kendall tau sanity: identical = 1, reversed = -1
  const tauSame = kendallTau({ a: 80, b: 50, c: 10 }, { a: 75, b: 40, c: 5 }, ["a", "b", "c"]);
  const tauRev = kendallTau({ a: 80, b: 50, c: 10 }, { a: 5, b: 40, c: 75 }, ["a", "b", "c"]);
  checks.push({
    name: "kendall_tau_math_verified",
    passed: tauSame === 1 && tauRev === -1,
    detail: `same=${tauSame}, reversed=${tauRev}`,
  });

  return {
    passed: checks.filter((c) => c.passed).length,
    total: checks.length,
    checks,
  };
}

// ---------------------------------------------------------------------------
// Real DB fixture loader (read-only)
// ---------------------------------------------------------------------------

async function loadRealCreatorAndCandidates(): Promise<{
  creatorId: string;
  creatorHandle: string;
  candidates: IntroCandidate[];
} | null> {
  const creator =
    (await db.creatorProfile.findFirst({
      where: { handleTiktok: { contains: "naveini" } },
    })) ?? (await db.creatorProfile.findFirst());
  if (!creator) return null;

  const connections = await db.connection.findMany({
    where: {
      creatorId: creator.id,
      OR: [{ isMutual: true }, { followsYou: true }],
    },
  });
  const byHandle = new Map<string, (typeof connections)[number]>();
  for (const conn of connections) {
    const k = normalize(conn.otherHandle);
    const prev = byHandle.get(k);
    if (!prev || (conn.isMutual && !prev.isMutual)) byHandle.set(k, conn);
  }

  const deals = await db.knownDeal.findMany({ orderBy: { seenAt: "desc" } });
  const businesses = await db.localBusiness.findMany({
    where: { OR: [{ igHandle: { not: null } }, { tiktokHandle: { not: null } }] },
  });
  const byBizHandle = new Map<string, (typeof businesses)[number]>();
  for (const b of businesses) {
    if (b.igHandle) byBizHandle.set(normalize(b.igHandle), b);
    if (b.tiktokHandle) byBizHandle.set(normalize(b.tiktokHandle), b);
  }

  const seen = new Set<string>();
  const candidates: IntroCandidate[] = [];
  for (const deal of deals) {
    const ch = normalize(deal.creatorHandle);
    const conn = byHandle.get(ch);
    if (!conn) continue;
    const bh = normalize(deal.businessHandle);
    const pairKey = `${bh}:${ch}`;
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);

    const local = byBizHandle.get(bh);
    const evidence = local
      ? parseUgcEvidence(local.ugcEvidence).filter(
          (e) => normalize(e.creatorHandle) === ch,
        )
      : [];
    const best =
      evidence.find((e) => e.url && e.url === deal.postUrl) ?? evidence[0];

    candidates.push({
      id: deal.id,
      personHandle: deal.creatorHandle,
      relation: conn.isMutual ? "MUTUAL" : "FOLLOWER",
      businessHandle: deal.businessHandle,
      localBusinessId: local?.id ?? null,
      businessName: local?.name ?? deal.businessHandle,
      stage: deal.stage,
      postedAt: best?.postedAt ?? null,
      sponsored: best?.sponsored ?? false,
      views: best?.views,
    });
  }

  return {
    creatorId: creator.id,
    creatorHandle: creator.handleTiktok ?? creator.name ?? creator.id,
    candidates,
  };
}

// ---------------------------------------------------------------------------
// Suite 2: Intro Ranking Consistency & Accuracy
// ---------------------------------------------------------------------------

async function runRankingSuite(options: {
  evalRuns: number;
  consensusRuns: number;
  compareLegacy: boolean;
  log: (line: string) => void;
}): Promise<RankingSuiteResult | null> {
  const loaded = await loadRealCreatorAndCandidates();
  if (!loaded?.candidates.length) return null;

  const creator = await creatorContext(loaded.creatorId);
  if (!creator) return null;

  const ordered = sortCandidatesCanonically(loaded.candidates);
  options.log(
    `[ranking] Loading research for ${ordered.length} real intros for ${loaded.creatorHandle}...`,
  );
  const researched = await researchIntroCandidates(creator, ordered);
  const ids = researched.map((r) => r.candidate.id);
  const labels = Object.fromEntries(
    researched.map((r) => [
      r.candidate.id,
      `${r.candidate.businessName} (@${normalize(r.candidate.personHandle)})`,
    ]),
  );

  // Run new rubric + consensus ranker N independent times
  const scoreRuns: Record<string, number>[] = [];
  const allRankings = [];
  let totalMs = 0;
  let fallbackCount = 0;

  for (let i = 0; i < options.evalRuns; i++) {
    const t0 = Date.now();
    options.log(
      `[ranking] Rubric+Consensus run ${i + 1}/${options.evalRuns} (${options.consensusRuns} internal passes)...`,
    );
    const result = await computeRankingUncached(creator, ordered, {
      runs: options.consensusRuns,
      researched,
    });
    totalMs += Date.now() - t0;
    if (result.status !== "ready") fallbackCount += 1;
    allRankings.push(result);
    scoreRuns.push(
      Object.fromEntries(ids.map((id) => [id, result.ranks[id]?.score ?? 0])),
    );
  }

  const consistency = measureRankingConsistency(scoreRuns, ids, labels);

  // Check closing-brand suppression across ALL runs
  const closingItems = researched.filter((r) => isClosing(r.brief));
  let closingChecks = 0;
  let closingSuppressed = 0;
  for (const run of scoreRuns) {
    for (const item of closingItems) {
      closingChecks += 1;
      if ((run[item.candidate.id] ?? 0) < SKIP_BELOW) closingSuppressed += 1;
    }
  }
  const closingSuppressedRate =
    closingChecks > 0 ? closingSuppressed / closingChecks : 1;

  // Check reason hygiene (no em dashes, no mismatch verdicts on kept items)
  let keptTotal = 0;
  let keptClean = 0;
  for (const ranking of allRankings) {
    for (const id of ids) {
      const r = ranking.ranks[id];
      if (!r || r.score < SKIP_BELOW) continue;
      keptTotal += 1;
      if (!/[\u2014\u2013]/.test(r.reason) && !MISMATCH_RE.test(r.reason)) {
        keptClean += 1;
      }
    }
  }
  const reasonHygieneRate = keptTotal > 0 ? keptClean / keptTotal : 1;

  let legacyComparison: RankingSuiteResult["legacyComparison"];
  if (options.compareLegacy) {
    const legacyRuns: Record<string, number>[] = [];
    let legacyMs = 0;
    for (let i = 0; i < options.evalRuns; i++) {
      const t0 = Date.now();
      options.log(
        `[ranking] Legacy v4 holistic run ${i + 1}/${options.evalRuns} (baseline comparison)...`,
      );
      const scores = await runLegacyHolisticRank(creator, researched);
      legacyMs += Date.now() - t0;
      if (scores) legacyRuns.push(scores);
    }
    if (legacyRuns.length >= 2) {
      const legacyConsistency = measureRankingConsistency(
        legacyRuns,
        ids,
        labels,
      );
      legacyComparison = {
        evalRuns: legacyRuns.length,
        avgLatencyMs: Math.round(legacyMs / legacyRuns.length),
        consistency: legacyConsistency,
        delta: {
          kendallTau: round3(
            consistency.avgKendallTau - legacyConsistency.avgKendallTau,
          ),
          spearmanRho: round3(
            consistency.avgSpearmanRho - legacyConsistency.avgSpearmanRho,
          ),
          skipAgreement: round3(
            consistency.skipAgreement - legacyConsistency.skipAgreement,
          ),
          recommendedAgreement: round3(
            consistency.recommendedAgreement -
              legacyConsistency.recommendedAgreement,
          ),
          top3Jaccard: round3(
            consistency.top3Jaccard - legacyConsistency.top3Jaccard,
          ),
          maxScoreDrift: round2(
            consistency.maxScoreDrift - legacyConsistency.maxScoreDrift,
          ),
          avgScoreDrift: round2(
            consistency.avgScoreDrift - legacyConsistency.avgScoreDrift,
          ),
        },
      };
    }
  }

  return {
    creator: loaded.creatorHandle,
    candidateCount: ordered.length,
    consensusRunsPerEval: options.consensusRuns,
    evalRuns: options.evalRuns,
    avgLatencyMs: Math.round(totalMs / options.evalRuns),
    fallbackCount,
    consistency,
    closingSuppressedRate: round3(closingSuppressedRate),
    closingBusinessesChecked: closingItems.map((c) => c.candidate.businessName),
    reasonHygieneRate: round3(reasonHygieneRate),
    legacyComparison,
  };
}

// ---------------------------------------------------------------------------
// Suite 3: UGC Creator Classifier Accuracy (labeled Kingston accounts)
// ---------------------------------------------------------------------------

const LABELED_UGC_CASES: Array<{
  candidate: UgcCandidate;
  isCreator: boolean;
}> = [
  {
    candidate: {
      handle: "kingstonfoodfinds",
      kinds: ["TIKTOK_MENTION"],
      followers: 14200,
      captions: ["Best brunch spots in Kingston ON — rating every dish 1-10 #ygkfood"],
    },
    isCreator: true,
  },
  {
    candidate: {
      handle: "queenscampusvlogs",
      kinds: ["TIKTOK_MENTION"],
      followers: 6400,
      captions: ["Come get iced matcha and study with me at Northside #queensu #kingston"],
    },
    isCreator: true,
  },
  {
    candidate: {
      handle: "sarah.eats.ontario",
      kinds: ["COAUTHOR"],
      followers: 28500,
      captions: ["AD | Trying the new summer patio menu at Atomica downtown Kingston"],
    },
    isCreator: true,
  },
  {
    candidate: {
      handle: "lifeofmaya_ugc",
      kinds: ["TAGGED_POST"],
      followers: 4100,
      captions: ["POV: cozy rainy Sunday coffee date in downtown Kingston"],
    },
    isCreator: true,
  },
  {
    candidate: {
      handle: "ygkeatsandtreats",
      kinds: ["TIKTOK_MENTION"],
      followers: 9300,
      captions: ["Trying Coffee Way Donuts for the first time — worth the hype?"],
    },
    isCreator: true,
  },
  {
    candidate: {
      handle: "visitkingston",
      kinds: ["BUSINESS_TAG"],
      followers: 42000,
      captions: ["Plan your weekend getaway to historic downtown Kingston! #VisitKingston"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "downtownkingstonbia",
      kinds: ["BUSINESS_TAG"],
      followers: 19500,
      captions: ["Support local businesses along Princess Street this weekend"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "theelectrictramsband",
      kinds: ["BUSINESS_TAG"],
      followers: 2300,
      captions: ["Playing live indie rock Friday night 9pm, $10 cover at the door"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "queensengineering_soc",
      kinds: ["TAGGED_POST"],
      followers: 8100,
      captions: ["Thanks to our sponsor for catering the Engineering Orientation banquet"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "kingstonwhigstandard",
      kinds: ["TAGGED_POST"],
      followers: 15000,
      captions: ["Local restaurant announces summer patio expansion — read the full article"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "dj_marcus_live",
      kinds: ["BUSINESS_TAG"],
      followers: 5100,
      captions: ["Spinning house & hip-hop sets every Saturday night 10pm-2am"],
    },
    isCreator: false,
  },
  {
    candidate: {
      handle: "monogramcoffee",
      kinds: ["BUSINESS_TAG"],
      followers: 31000,
      captions: ["Direct trade espresso beans roasted in Calgary, now pouring in Kingston"],
    },
    isCreator: false,
  },
];

async function runUgcSuite(log: (line: string) => void): Promise<UgcSuiteResult> {
  const city = getCity("kingston-on")!;
  log(`[ugc] Classifying ${LABELED_UGC_CASES.length} labeled Kingston accounts...`);
  const t0 = Date.now();
  const res = await classifyCreators(
    "Northside Espresso + Kitchen",
    city,
    LABELED_UGC_CASES.map((c) => c.candidate),
    { skipCache: true },
  );
  const latencyMs = Date.now() - t0;

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  const falsePositives: string[] = [];
  const falseNegatives: string[] = [];

  for (const item of LABELED_UGC_CASES) {
    const predicted = res.creators.has(item.candidate.handle);
    if (predicted && item.isCreator) tp += 1;
    else if (predicted && !item.isCreator) {
      fp += 1;
      falsePositives.push(item.candidate.handle);
    } else if (!predicted && item.isCreator) {
      fn += 1;
      falseNegatives.push(item.candidate.handle);
    } else tn += 1;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;

  return {
    method: res.method,
    latencyMs,
    total: LABELED_UGC_CASES.length,
    tp,
    fp,
    fn,
    tn,
    precision: round3(precision),
    recall: round3(recall),
    f1: round3(f1),
    falsePositives,
    falseNegatives,
  };
}

// ---------------------------------------------------------------------------
// Suite 4: Brand Brief Grounding & Closing Detection
// ---------------------------------------------------------------------------

async function runBriefSuite(
  log: (line: string) => void,
): Promise<BriefSuiteResult> {
  const targets = [
    { name: "The Tea Room", expectClosing: true },
    { name: "The Shuroop", expectClosing: true },
    { name: "Atomica", expectClosing: false },
    { name: "Northside", expectClosing: false },
    { name: "Coffee Way Donuts", expectClosing: false },
  ];
  log(`[brief] Checking ${targets.length} Kingston brand briefs...`);
  const businesses = await db.localBusiness.findMany({
    where: {
      cityKey: "kingston-on",
      name: { in: targets.map((t) => t.name) },
    },
    select: { id: true, name: true },
  });
  const briefs = await cachedBrandBriefs(businesses.map((b) => b.id));
  const byName = new Map(businesses.map((b) => [b.name, b]));

  const cases: BriefCaseResult[] = [];
  for (const target of targets) {
    const biz = byName.get(target.name);
    const brief = biz ? briefs.get(biz.id) : undefined;
    if (!brief) {
      cases.push({
        businessName: target.name,
        expectClosing: target.expectClosing,
        checks: [{ name: "brief_present", passed: false, detail: "not cached" }],
        passed: false,
      });
      continue;
    }
    const checks = checkBrandBrief(brief, target.expectClosing);
    cases.push({
      businessName: target.name,
      expectClosing: target.expectClosing,
      checks,
      passed: checks.every((c) => c.passed),
    });
  }

  return {
    passed: cases.filter((c) => c.passed).length,
    total: cases.length,
    cases,
  };
}

// ---------------------------------------------------------------------------
// Suite 5: Warm Intro Writer (guardrails + LLM-as-a-Judge)
// ---------------------------------------------------------------------------

async function runIntroDraftSuite(options: {
  useJudge: boolean;
  log: (line: string) => void;
}): Promise<IntroDraftSuiteResult> {
  const loaded = await loadRealCreatorAndCandidates();
  if (!loaded) return { passed: 0, total: 0, cases: [] };

  const creator = await creatorContext(loaded.creatorId);
  if (!creator) return { passed: 0, total: 0, cases: [] };
  const firstName =
    (creator.name ?? creator.username).split(/\s+/)[0] ?? creator.username;

  // Pick 2 real open Kingston intros (Atomica + Coffee Way Donuts / Northside)
  const preferred = ["Atomica", "Coffee Way Donuts", "Northside"];
  const picked: IntroCandidate[] = [];
  for (const name of preferred) {
    const match = loaded.candidates.find((c) => c.businessName === name);
    if (match && picked.length < 2) picked.push(match);
  }
  if (!picked.length) picked.push(...loaded.candidates.slice(0, 2));

  const cases: IntroDraftCaseResult[] = [];
  for (const cand of picked) {
    options.log(
      `[intro] Drafting uncached warm intro for ${cand.businessName} via @${normalize(cand.personHandle)}...`,
    );
    const t0 = Date.now();
    const draft = await draftWarmIntro({
      creatorId: loaded.creatorId,
      personHandle: cand.personHandle,
      localBusinessId: cand.localBusinessId ?? undefined,
      businessHandle: cand.businessHandle,
      force: true,
      skipCache: true,
    });
    const latencyMs = Date.now() - t0;

    const checks = checkWarmIntroDraft({
      message: draft.message,
      hooks: draft.hooks,
      ai: draft.ai,
      creatorFirstName: firstName,
    });

    let judge: DraftJudgeScore | null = null;
    if (options.useJudge && draft.ai) {
      const briefs = cand.localBusinessId
        ? await cachedBrandBriefs([cand.localBusinessId])
        : new Map<string, { summary: string }>();
      const brief = cand.localBusinessId
        ? briefs.get(cand.localBusinessId)
        : undefined;
      judge = await judgeDraft({
        kind: "warm-intro",
        context: [
          `Creator: ${creator.name ?? creator.username} (@${creator.handleTiktok ?? ""})`,
          `Creator niche: ${parseStringArray(creator.niche).join(", ") || "none"}`,
          `Creator bio: ${creator.bio ?? ""}`,
          creator.brandPlan
            ? `Creator brand plan: ${creator.brandPlan.slice(0, 400)}`
            : "",
          `Person: @${normalize(cand.personHandle)} (${cand.relation})`,
          `Business: ${cand.businessName}${brief?.summary ? ` — ${brief.summary}` : ""}`,
          `Hooks claimed by writer: ${draft.hooks.join(" | ")}`,
        ]
          .filter(Boolean)
          .join("\n"),
        draft: draft.message,
      });
    }

    cases.push({
      businessName: cand.businessName,
      personHandle: normalize(cand.personHandle),
      latencyMs,
      checks,
      passed:
        checks.every((c) => c.passed) &&
        (!judge || (judge.groundedness >= 4 && judge.voice >= 4)),
      judge,
    });
  }

  return {
    passed: cases.filter((c) => c.passed).length,
    total: cases.length,
    cases,
  };
}

// ---------------------------------------------------------------------------
// Suite 6: Cold Pitch Writer across all 3 channels
// ---------------------------------------------------------------------------

async function runPitchSuite(options: {
  useJudge: boolean;
  log: (line: string) => void;
}): Promise<PitchSuiteResult> {
  const loaded = await loadRealCreatorAndCandidates();
  if (!loaded) return { passed: 0, total: 0, cases: [] };
  const creator = await draftCreator(loaded.creatorId);
  if (!creator) return { passed: 0, total: 0, cases: [] };

  const businesses = await db.localBusiness.findMany({
    where: {
      cityKey: "kingston-on",
      ugcStatus: { in: ["CONFIRMED", "LIKELY"] },
    },
    take: 3,
    orderBy: { name: "asc" },
  });
  if (!businesses.length) return { passed: 0, total: 0, cases: [] };

  const matrix: Array<{
    channel: PitchChannel;
    offer: "GIFTED" | "PAID" | "OPEN";
    bizIndex: number;
  }> = [
    { channel: "EMAIL", offer: "OPEN", bizIndex: 0 },
    { channel: "PHONE", offer: "GIFTED", bizIndex: Math.min(1, businesses.length - 1) },
    { channel: "TIKTOK", offer: "PAID", bizIndex: Math.min(2, businesses.length - 1) },
  ];

  const cases: PitchCaseResult[] = [];
  for (const spec of matrix) {
    const biz = businesses[spec.bizIndex];
    if (!biz) continue;
    options.log(
      `[pitch] Drafting ${spec.channel} (${spec.offer}) pitch for ${biz.name}...`,
    );
    const t0 = Date.now();
    const draft = await draftPitch({
      creator,
      business: {
        name: biz.name,
        category: biz.category,
        cityKey: biz.cityKey,
        ugcEvidence: biz.ugcEvidence,
        ugcCreators: biz.ugcCreators,
      },
      offer: spec.offer,
      channel: spec.channel,
    });
    const latencyMs = Date.now() - t0;

    const checks = checkColdPitchDraft(draft, spec.channel);

    let judge: DraftJudgeScore | null = null;
    if (options.useJudge && draft.ai) {
      judge = await judgeDraft({
        kind: "cold-pitch",
        context: [
          `Channel: ${spec.channel}, Offer: ${spec.offer}`,
          `Creator: ${creator.name ?? creator.username}, niche: ${parseStringArray(creator.niche).join(", ") || "none"}, bio: ${creator.bio ?? ""}`,
          creator.brandPlan
            ? `Creator brand plan: ${creator.brandPlan.slice(0, 400)}`
            : "",
          `Business: ${biz.name} (${biz.category ?? "food"}), Kingston ON`,
          `Known creators who posted about them: ${parseStringArray(biz.ugcCreators).slice(0, 3).join(", ") || "none"}`,
        ]
          .filter(Boolean)
          .join("\n"),
        draft: `${draft.subject ? `Subject: ${draft.subject}\n\n` : ""}${draft.message}`,
      });
    }

    cases.push({
      businessName: biz.name,
      channel: spec.channel,
      offer: spec.offer,
      latencyMs,
      checks,
      passed:
        checks.every((c) => c.passed) &&
        (!judge || (judge.groundedness >= 4 && judge.voice >= 4)),
      judge,
    });
  }

  return {
    passed: cases.filter((c) => c.passed).length,
    total: cases.length,
    cases,
  };
}

// ---------------------------------------------------------------------------
// Suite 7: Tailored Portfolio Video Selector (validity + stability)
// ---------------------------------------------------------------------------

async function runVideoSuite(options: {
  log: (line: string) => void;
}): Promise<VideoSuiteResult | null> {
  const creator =
    (await db.creatorProfile.findFirst({
      where: { handleTiktok: { contains: "naveini" } },
      include: { portfolioItems: { orderBy: { createdAt: "desc" } } },
    })) ??
    (await db.creatorProfile.findFirst({
      include: { portfolioItems: { orderBy: { createdAt: "desc" } } },
    }));
  if (!creator?.portfolioItems.length) return null;

  const business =
    (await db.localBusiness.findFirst({
      where: { cityKey: "kingston-on", name: "Northside" },
    })) ??
    (await db.localBusiness.findFirst({
      where: { cityKey: "kingston-on", ugcStatus: "CONFIRMED" },
    }));
  if (!business) return null;

  const videos = creator.portfolioItems.map((item) => ({
    id: item.id,
    type: item.type,
    url: item.url,
    thumbnailUrl: item.thumbnailUrl,
    title: item.title,
    description: item.description,
    tags: parseStringArray(item.tags),
    views: item.views,
    likes: item.likes,
    shares: item.shares,
    postedAt: item.postedAt,
    createdAt: item.createdAt,
  }));

  const validIds = new Set(videos.map((v) => v.id));
  const brandMatchedIds = new Set(
    videos
      .filter((v) => businessMatchScore(v, business) > 0)
      .map((v) => v.id),
  );

  const selectInput = {
    creator: {
      name: creator.name,
      niche: parseStringArray(creator.niche),
      bio: creator.bio,
      brandPlan: creator.brandPlan,
    },
    business: {
      id: business.id,
      name: business.name,
      category: business.category,
      cityKey: business.cityKey,
      ugcEvidence: business.ugcEvidence,
      ugcCreators: business.ugcCreators,
      igHandle: business.igHandle,
    },
    videos,
  };

  const runs = 2;
  const picksPerRun: string[][] = [];
  let totalMs = 0;
  for (let i = 0; i < runs; i++) {
    options.log(
      `[videos] Selecting portfolio clips for ${business.name} (run ${i + 1}/${runs})...`,
    );
    const t0 = Date.now();
    picksPerRun.push(await selectPitchVideos(selectInput));
    totalMs += Date.now() - t0;
  }

  const runOverlapJaccard = round3(
    jaccard(picksPerRun[0] ?? [], picksPerRun[1] ?? []),
  );
  const checks = checkVideoSelection({
    picks: picksPerRun[0] ?? [],
    validIds,
    brandMatchedIds,
  });

  return {
    businessName: business.name,
    runs,
    avgLatencyMs: Math.round(totalMs / runs),
    runOverlapJaccard,
    checks,
    passed: checks.every((c) => c.passed),
    picksPerRun,
  };
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

export async function runEvalSuite(
  options: EvalOptions = {},
): Promise<EvalReport> {
  const suite = options.suite ?? "all";
  const runs = Math.max(2, Math.min(5, options.runs ?? 3));
  const consensusRuns = Math.max(
    1,
    Math.min(5, options.consensusRuns ?? DEFAULT_CONSENSUS_RUNS),
  );
  const compareLegacy = options.compareLegacy ?? true;
  const useJudge = options.useJudge ?? true;
  const log = options.log ?? (() => undefined);

  const startedAt = Date.now();
  const criticalFailures: string[] = [];

  const report: EvalReport = {
    generatedAt: new Date().toISOString(),
    model: process.env.EXTRACTOR_MODEL ?? "extractor/default",
    suite,
    durationMs: 0,
    criticalFailures,
  };

  if (suite === "all" || suite === "unit") {
    report.unit = runUnitSuite();
    if (report.unit.passed < report.unit.total) {
      criticalFailures.push(
        `Unit invariants failed (${report.unit.passed}/${report.unit.total})`,
      );
    }
  }

  if (suite === "all" || suite === "ranking") {
    const ranking = await runRankingSuite({
      evalRuns: runs,
      consensusRuns,
      compareLegacy,
      log,
    });
    if (ranking) {
      report.ranking = ranking;
      if (ranking.closingSuppressedRate < 1) {
        criticalFailures.push(
          `Closing business leaked above SKIP_BELOW (suppressed=${ranking.closingSuppressedRate})`,
        );
      }
      if (ranking.consistency.skipAgreement < 0.9) {
        criticalFailures.push(
          `Ranking skip agreement too low (${ranking.consistency.skipAgreement})`,
        );
      }
    }
  }

  if (suite === "all" || suite === "ugc") {
    report.ugc = await runUgcSuite(log);
    if (report.ugc.f1 < 0.8) {
      criticalFailures.push(`UGC classifier F1 below 0.80 (${report.ugc.f1})`);
    }
  }

  if (suite === "all" || suite === "brief") {
    report.brief = await runBriefSuite(log);
    const closingLeak = report.brief.cases.some(
      (c) =>
        c.expectClosing &&
        c.checks.some(
          (ch) => ch.name === "closing_status_accuracy" && !ch.passed,
        ),
    );
    if (closingLeak) {
      criticalFailures.push("Brand brief failed closing-status detection");
    }
  }

  if (suite === "all" || suite === "intro") {
    report.intro = await runIntroDraftSuite({ useJudge, log });
  }

  if (suite === "all" || suite === "pitch") {
    report.pitch = await runPitchSuite({ useJudge, log });
    const linkFail = report.pitch.cases.some((c) =>
      c.checks.some((ch) => ch.name === "channel_link_policy" && !ch.passed),
    );
    if (linkFail) {
      criticalFailures.push("Cold pitch violated channel {link}/URL policy");
    }
  }

  if (suite === "all" || suite === "videos") {
    const videos = await runVideoSuite({ log });
    if (videos) {
      report.videos = videos;
      const hallucinated = videos.checks.some(
        (ch) => ch.name === "zero_hallucinated_ids" && !ch.passed,
      );
      if (hallucinated) {
        criticalFailures.push("Video selector returned hallucinated item ID");
      }
    }
  }

  report.durationMs = Date.now() - startedAt;
  return report;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
