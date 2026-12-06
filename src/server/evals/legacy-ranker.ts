import { z } from "zod";

import { extractJson, parseStringArray } from "~/lib/json";
import type { CreatorContext } from "~/server/intros/draft";
import {
  isClosing,
  MISMATCH_RE,
  SKIP_BELOW,
  type ResearchedIntro,
} from "~/server/intros/rank";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * Legacy v4 holistic 0-100 intro ranker, preserved strictly for before-vs-after
 * consistency benchmarking in `pnpm eval`. Production code uses the rubric +
 * consensus ranker in `src/server/intros/rank.ts`.
 */

const RANK_TIMEOUT_MS = 90_000;

const legacyRankSchema = z.object({
  ranked: z
    .array(
      z.object({
        id: z.string(),
        score: z.number().min(0).max(100),
        reason: z.string().max(120),
        skip: z.boolean().optional(),
        similar: z.enum(["yes", "partly", "no"]).optional(),
      }),
    )
    .min(1),
});

function monthsAgo(iso: string | null): number | null {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time)
    ? null
    : (Date.now() - time) / (30 * 24 * 60 * 60 * 1000);
}

function buildLegacyPrompt(
  creator: CreatorContext,
  items: ResearchedIntro[],
): string {
  const creatorText = [
    `Name: ${creator.name ?? creator.username}`,
    creator.city && `City: ${creator.city.name}`,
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

  const candidatesText = items
    .map((item) => {
      const { candidate, feed, brief, common, postCaption } = item;
      const age = monthsAgo(candidate.postedAt);
      const person = candidate.personHandle.replace(/^@/, "").trim().toLowerCase();
      return [
        `id: ${candidate.id}`,
        `Person: @${person} (${candidate.relation === "MUTUAL" ? "mutual" : "follows the creator"})`,
        feed?.bio && `  Bio: ${feed.bio.replace(/\s+/g, " ").slice(0, 160)}`,
        feed?.videos.length &&
          `  Their recent videos: ${feed.videos
            .slice(0, 5)
            .map((v) => `"${v.caption.replace(/\s+/g, " ").slice(0, 70)}"`)
            .join("; ")}`,
        `Brand: ${candidate.businessName}${brief?.ai ? `: ${brief.summary}` : ""}`,
        brief?.knownFor.length && `  Known for: ${brief.knownFor.join(", ")}`,
        `Deal: ${candidate.sponsored ? "paid/gifted post" : "organic post"}${age !== null ? `, ${Math.round(age)} months ago` : ""}${postCaption ? `, caption "${postCaption.replace(/\s+/g, " ").slice(0, 120)}"` : ""}`,
        common.length && `  Common ground: ${common.join("; ")}`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");

  return `You're curating warm-intro opportunities for a UGC creator. Each one is a person in their circle who already made content for a local brand; the creator would ask that person for an intro to the brand.

Rank them best first for THIS creator. Weigh, in order:
1. Content similarity: does the person make content like the creator (topics, style, school/city, audience)? A similar creator's intro is more credible and the brand clearly likes that kind of content.
2. Brand fit: does the brand suit the creator's content and direction?
3. Deal quality: recent, paid or gifted beats old and organic.
4. The brand must still be operating. Anything closed or closing goes to the bottom with a low score.
5. Relationship: a mutual is warmer than a follower.

Only show intros the creator should actually act on. For each intro first decide "similar": "yes" if the person makes the same kind of content as the creator, "partly" if they overlap on something real (same school/city lifestyle, same format), "no" if their content is in a different niche (e.g. a literature or food-review account for a tech/campus-life creator). Any "no" is skipped and hidden, however good the deal is.

Then return a score 0-100, "skip": true if it isn't worth pursuing (similar "no", closed or closing brand, the brand doesn't suit the creator), and a reason: under 10 words, concrete, addressed to the creator, no em dashes, and refer to the person as "they" (never he/she).

Reply with ONLY JSON: {"ranked": [{"id": string, "similar": "yes" | "partly" | "no", "score": number, "skip": boolean, "reason": string}]} containing every id once.

Creator:
${creatorText}

Intros:
${candidatesText}`;
}

export async function runLegacyHolisticRank(
  creator: CreatorContext,
  items: ResearchedIntro[],
): Promise<Record<string, number> | null> {
  try {
    const text = await runAgentPrompt(
      buildLegacyPrompt(creator, items),
      RANK_TIMEOUT_MS,
    );
    const parsed = extractJson(text, legacyRankSchema);
    if (!parsed) return null;
    const closing = new Set(
      items.filter((i) => isClosing(i.brief)).map((i) => i.candidate.id),
    );
    const scores: Record<string, number> = {};
    for (const row of parsed.ranked) {
      const skip =
        row.skip === true ||
        row.similar === "no" ||
        MISMATCH_RE.test(row.reason) ||
        closing.has(row.id);
      scores[row.id] = skip ? Math.min(row.score, SKIP_BELOW - 15) : row.score;
    }
    return scores;
  } catch {
    return null;
  }
}
