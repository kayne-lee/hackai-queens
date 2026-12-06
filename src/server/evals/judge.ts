import { z } from "zod";

import { extractJson } from "~/lib/json";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * Lightweight LLM-as-a-Judge evaluator for outreach drafts (warm intros and
 * cold pitches). Grades groundedness, specificity, and natural creator voice
 * on a strict 1-5 anchored scale.
 */

const JUDGE_TIMEOUT_MS = 45_000;

const judgeSchema = z.object({
  groundedness: z.number().int().min(1).max(5),
  specificity: z.number().int().min(1).max(5),
  voice: z.number().int().min(1).max(5),
  inventedClaims: z.array(z.string().max(120)).max(5).default([]),
  note: z.string().max(180),
});

export type DraftJudgeScore = z.infer<typeof judgeSchema>;

export async function judgeDraft(input: {
  kind: "warm-intro" | "cold-pitch";
  context: string;
  draft: string;
}): Promise<DraftJudgeScore | null> {
  const prompt = `You are a strict QA evaluator grading an AI-generated ${input.kind === "warm-intro" ? "warm-intro DM" : "cold pitch"} written for a local UGC creator.

Grade the draft ONLY against the provided ground-truth context below on three 1-5 dimensions:
- "groundedness" (1-5): 5 = every fact, visit, dish, or shared detail appears in the context (zero hallucination); 3 = minor stretch; 1-2 = invents personal visits ("the first time I went"), fake shared history, or unsupported numbers.
- "specificity" (1-5): 5 = unmistakably written for this exact brand/person using concrete details; 3 = partially tailored; 1-2 = generic template where any brand name could be swapped in.
- "voice" (1-5): 5 = sounds like a real local creator/student, concise and natural; 3 = slightly stiff; 1-2 = robotic marketer, buzzwordy, or awkward.
- "inventedClaims": array of any ungrounded claims found (empty [] if none).
- "note": one short sentence explaining the scores.

Reply with ONLY JSON: {"groundedness": 1-5, "specificity": 1-5, "voice": 1-5, "inventedClaims": string[], "note": string}

Ground-truth context:
${input.context}

Draft to evaluate:
${input.draft}`;

  try {
    const text = await runAgentPrompt(prompt, JUDGE_TIMEOUT_MS);
    const parsed = extractJson(text, judgeSchema);
    if (!parsed) return null;
    return {
      groundedness: parsed.groundedness,
      specificity: parsed.specificity,
      voice: parsed.voice,
      inventedClaims: parsed.inventedClaims ?? [],
      note: parsed.note,
    };
  } catch {
    return null;
  }
}
