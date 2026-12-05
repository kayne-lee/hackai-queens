import { readFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

/**
 * Personal Brand Plan coach.
 *
 * The persona + instructions live in `brand-plan.md` (developer-authored, not
 * creator-visible). The file is read once at module load — which happens at
 * server boot via `instrumentation.ts` — so editing it requires a dev-server
 * restart.
 */

const INSTRUCTIONS_PATH = path.join(
  process.cwd(),
  "src/server/agents/brand-plan.md",
);

const FALLBACK =
  "You are Nova, a brand strategist helping a UGC creator define a Personal Brand Plan.";

function loadInstructions(): string {
  try {
    return readFileSync(INSTRUCTIONS_PATH, "utf8").trim();
  } catch {
    return FALLBACK;
  }
}

export const BRAND_PLAN_AGENT = {
  name: "Nova",
  instructions: loadInstructions(),
} as const;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

export type BrandPlanChatMessage = z.infer<typeof chatMessageSchema>;

export function transcript(
  messages: { role: string; content: string }[],
): string {
  return messages
    .map((message) => {
      const who = message.role === "user" ? "Creator" : "Strategist";
      return `${who}: ${message.content}`;
    })
    .join("\n");
}

export function buildBrandPlanPrompt(input: {
  name: string | null;
  niche: string;
  bio: string | null;
  city?: string | null;
  followerCount: number | null;
  avgViews: number | null;
  currentPlan?: string | null;
  messages: { role: string; content: string }[];
}): string {
  const currentPlan = input.currentPlan?.trim();
  return `${BRAND_PLAN_AGENT.instructions}

You are ${BRAND_PLAN_AGENT.name}. Speak in first person as ${BRAND_PLAN_AGENT.name}.
Creator context: name=${input.name ?? "unknown"}; niche=${input.niche || "unknown"}; bio=${input.bio ?? "n/a"}; city=${input.city ?? "unknown"}; followers=${input.followerCount ?? "n/a"}; avg views=${input.avgViews ?? "n/a"}.
${
  currentPlan
    ? `The creator's saved plan is:\n"""${currentPlan}"""`
    : "The creator has no saved plan yet."
}

Conversation so far:
${transcript(input.messages)}

Reply now as ${BRAND_PLAN_AGENT.name}. Do not repeat the transcript.`;
}
