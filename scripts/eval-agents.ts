/**
 * Multi-agent evaluation & consistency CLI (`pnpm eval`).
 *
 * Examples:
 *   pnpm eval                          # full suite + before/after ranking consistency
 *   pnpm eval --suite unit             # instant deterministic checks only (offline)
 *   pnpm eval --suite ranking --runs 3 # ranking consistency benchmark only
 *   pnpm eval --no-legacy --no-judge   # faster regression pass
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  runEvalSuite,
  type EvalReport,
  type EvalSuiteName,
} from "~/server/evals/runner";
import { closeOpenCodeHost } from "~/server/opencode/client";

const VALID_SUITES = new Set<EvalSuiteName>([
  "all",
  "unit",
  "ranking",
  "ugc",
  "brief",
  "intro",
  "pitch",
  "videos",
]);

function parseArgs(argv: string[]) {
  let suite: EvalSuiteName = "all";
  let runs = 3;
  let consensusRuns = 3;
  let compareLegacy = true;
  let useJudge = true;
  let outPath = "docs/eval-report.json";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--suite" && argv[i + 1]) {
      const value = argv[++i] as EvalSuiteName;
      if (!VALID_SUITES.has(value)) {
        throw new Error(
          `Unknown --suite "${value}". Expected one of: ${[...VALID_SUITES].join(", ")}`,
        );
      }
      suite = value;
    } else if (arg === "--runs" && argv[i + 1]) {
      runs = Number(argv[++i]) || 3;
    } else if (arg === "--consensus" && argv[i + 1]) {
      consensusRuns = Number(argv[++i]) || 3;
    } else if (arg === "--no-legacy") {
      compareLegacy = false;
    } else if (arg === "--no-judge") {
      useJudge = false;
    } else if (arg === "--no-save") {
      outPath = "";
    } else if (arg === "--out" && argv[i + 1] !== undefined) {
      outPath = argv[++i]!;
    }
  }

  return { suite, runs, consensusRuns, compareLegacy, useJudge, outPath };
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function printReport(report: EvalReport) {
  console.log("\n==============================================================");
  console.log("  CREATOR CIRCLE — MULTI-AGENT EVAL & CONSISTENCY REPORT");
  console.log("==============================================================");
  console.log(
    `Model: ${report.model} | Suite: ${report.suite} | Duration: ${(report.durationMs / 1000).toFixed(1)}s`,
  );

  if (report.unit) {
    console.log(
      `\n[1] Deterministic Unit Invariants: ${report.unit.passed}/${report.unit.total} passed`,
    );
    for (const c of report.unit.checks) {
      console.log(
        `    ${c.passed ? "PASS" : "FAIL"}  ${c.name}${c.detail ? ` (${c.detail})` : ""}`,
      );
    }
  }

  if (report.ranking) {
    const r = report.ranking;
    const c = r.consistency;
    console.log(
      `\n[2] Intro Ranking Consistency (${r.candidateCount} intros × ${r.evalRuns} independent runs, ${r.consensusRunsPerEval}-pass consensus)`,
    );
    console.log(
      `    Kendall tau:           ${c.avgKendallTau.toFixed(3)}   | Spearman rho:          ${c.avgSpearmanRho.toFixed(3)}`,
    );
    console.log(
      `    Skip agreement:        ${pct(c.skipAgreement)}  | #recommended agree:    ${pct(c.recommendedAgreement)}`,
    );
    console.log(
      `    Kept-set Jaccard:      ${pct(c.keptSetJaccard)}  | Top-3 Jaccard:         ${pct(c.top3Jaccard)}`,
    );
    console.log(
      `    Avg / Max score drift: ${c.avgScoreDrift.toFixed(2)} / ${c.maxScoreDrift.toFixed(2)} pts | Avg latency: ${(r.avgLatencyMs / 1000).toFixed(1)}s`,
    );
    console.log(
      `    Closing suppression:   ${pct(r.closingSuppressedRate)} (${r.closingBusinessesChecked.join(", ") || "none"})`,
    );
    console.log(`    Reason hygiene:        ${pct(r.reasonHygieneRate)}`);

    if (r.legacyComparison) {
      const leg = r.legacyComparison.consistency;
      const d = r.legacyComparison.delta;
      const sign = (n: number) => (n >= 0 ? `+${n.toFixed(3)}` : n.toFixed(3));
      const signPts = (n: number) => (n >= 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
      console.log("\n    Before (Legacy v4 Holistic 0-100) vs After (v5 Rubric + Consensus):");
      console.log(
        `      Kendall tau:        ${leg.avgKendallTau.toFixed(3)} -> ${c.avgKendallTau.toFixed(3)} (${sign(d.kendallTau)})`,
      );
      console.log(
        `      Spearman rho:       ${leg.avgSpearmanRho.toFixed(3)} -> ${c.avgSpearmanRho.toFixed(3)} (${sign(d.spearmanRho)})`,
      );
      console.log(
        `      Top-3 Jaccard:      ${pct(leg.top3Jaccard)} -> ${pct(c.top3Jaccard)} (${sign(d.top3Jaccard)})`,
      );
      console.log(
        `      Skip agreement:     ${pct(leg.skipAgreement)} -> ${pct(c.skipAgreement)} (${sign(d.skipAgreement)})`,
      );
      console.log(
        `      #recommended agree: ${pct(leg.recommendedAgreement)} -> ${pct(c.recommendedAgreement)} (${sign(d.recommendedAgreement)})`,
      );
      console.log(
        `      Avg score drift:    ${leg.avgScoreDrift.toFixed(2)} -> ${c.avgScoreDrift.toFixed(2)} pts (${signPts(d.avgScoreDrift)})`,
      );
      console.log(
        `      Max score drift:    ${leg.maxScoreDrift.toFixed(2)} -> ${c.maxScoreDrift.toFixed(2)} pts (${signPts(d.maxScoreDrift)})`,
      );
    }

    console.log("\n    Per-intro score stability (v5):");
    for (const item of c.perItem) {
      const tag = item.consistentSkip ? "stable" : "FLIP  ";
      console.log(
        `      [${tag}] ${(item.label ?? item.id).padEnd(42)} scores=[${item.scores.join(", ")}] drift=${item.drift}`,
      );
    }
  }

  if (report.ugc) {
    const u = report.ugc;
    console.log(
      `\n[3] UGC Creator Classifier (${u.total} labeled accounts, method=${u.method}, ${(u.latencyMs / 1000).toFixed(1)}s)`,
    );
    console.log(
      `    Precision: ${pct(u.precision)} | Recall: ${pct(u.recall)} | F1: ${pct(u.f1)} (TP=${u.tp} FP=${u.fp} FN=${u.fn} TN=${u.tn})`,
    );
    if (u.falsePositives.length) {
      console.log(`    False positives: ${u.falsePositives.join(", ")}`);
    }
    if (u.falseNegatives.length) {
      console.log(`    False negatives: ${u.falseNegatives.join(", ")}`);
    }
  }

  if (report.brief) {
    console.log(
      `\n[4] Brand Briefs: ${report.brief.passed}/${report.brief.total} passed`,
    );
    for (const c of report.brief.cases) {
      const failed = c.checks.filter((ch) => !ch.passed).map((ch) => ch.name);
      console.log(
        `    ${c.passed ? "PASS" : "FAIL"}  ${c.businessName} (expectClosing=${c.expectClosing})${failed.length ? ` failed=[${failed.join(", ")}]` : ""}`,
      );
    }
  }

  if (report.intro) {
    console.log(
      `\n[5] Warm Intro Writer: ${report.intro.passed}/${report.intro.total} passed`,
    );
    for (const c of report.intro.cases) {
      const failed = c.checks.filter((ch) => !ch.passed).map((ch) => ch.name);
      const j = c.judge
        ? ` | judge G=${c.judge.groundedness}/5 S=${c.judge.specificity}/5 V=${c.judge.voice}/5`
        : "";
      console.log(
        `    ${c.passed ? "PASS" : "FAIL"}  ${c.businessName} (@${c.personHandle}, ${(c.latencyMs / 1000).toFixed(1)}s)${j}${failed.length ? ` failed=[${failed.join(", ")}]` : ""}`,
      );
    }
  }

  if (report.pitch) {
    console.log(
      `\n[6] Cold Pitch Writer (EMAIL / PHONE / TIKTOK): ${report.pitch.passed}/${report.pitch.total} passed`,
    );
    for (const c of report.pitch.cases) {
      const failed = c.checks.filter((ch) => !ch.passed).map((ch) => ch.name);
      const j = c.judge
        ? ` | judge G=${c.judge.groundedness}/5 S=${c.judge.specificity}/5 V=${c.judge.voice}/5`
        : "";
      console.log(
        `    ${c.passed ? "PASS" : "FAIL"}  ${c.channel.padEnd(6)} ${c.offer.padEnd(6)} ${c.businessName} (${(c.latencyMs / 1000).toFixed(1)}s)${j}${failed.length ? ` failed=[${failed.join(", ")}]` : ""}`,
      );
    }
  }

  if (report.videos) {
    const v = report.videos;
    const failed = v.checks.filter((ch) => !ch.passed).map((ch) => ch.name);
    console.log(
      `\n[7] Portfolio Video Selector (${v.businessName}, ${v.runs} runs, ${(v.avgLatencyMs / 1000).toFixed(1)}s avg)`,
    );
    console.log(
      `    ${v.passed ? "PASS" : "FAIL"}  Run-to-run overlap Jaccard: ${pct(v.runOverlapJaccard)}${failed.length ? ` | failed=[${failed.join(", ")}]` : ""}`,
    );
  }

  console.log("\n--------------------------------------------------------------");
  if (report.criticalFailures.length) {
    console.log("CRITICAL FAILURES:");
    for (const f of report.criticalFailures) console.log(`  - ${f}`);
  } else {
    console.log("ALL CRITICAL INVARIANTS PASSED.");
  }
  console.log("==============================================================\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = await runEvalSuite({
    suite: opts.suite,
    runs: opts.runs,
    consensusRuns: opts.consensusRuns,
    compareLegacy: opts.compareLegacy,
    useJudge: opts.useJudge,
    log: (line) => console.log(line),
  });

  printReport(report);

  if (opts.outPath) {
    const resolved = path.resolve(opts.outPath);
    await mkdir(path.dirname(resolved), { recursive: true });
    await writeFile(resolved, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(`Saved JSON report to ${opts.outPath}`);
  }

  await closeOpenCodeHost();
  process.exit(report.criticalFailures.length ? 1 : 0);
}

main().catch(async (error: unknown) => {
  console.error("Eval runner failed:", error);
  await closeOpenCodeHost();
  process.exit(1);
});
