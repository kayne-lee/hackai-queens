import { z } from "zod";

import { extractJson, parseStringArray, parseUgcEvidence } from "~/lib/json";
import {
  businessMatchScore,
  recommendIds,
  type RecommendItem,
} from "~/lib/portfolio-recommend";
import { getCity } from "~/server/discovery/cities";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * Agentic video selection for a pitch portfolio. The model reads the creator's
 * video captions/tags and picks the clips that best fit the business (instead
 * of a pure name match). If the model is unavailable or returns nothing usable
 * we fall back to the deterministic {@link recommendIds}, so this never fails.
 *
 * This mirrors the warm-intro drafting flow: it reports each step so the UI can
 * show live status while the background job runs.
 */

const SELECT_TIMEOUT_MS = 60_000;
const MAX_PICKS = 6;
/** Top up to at least this many if the model only chose a couple. */
const MIN_PICKS = 4;
/** Cap how many captions we send (business matches first). */
const MAX_CANDIDATES = 60;

const selectionSchema = z.object({
  itemIds: z.array(z.string()).max(12).default([]),
});

export type SelectVideo = RecommendItem;

export type SelectCreator = {
  name: string | null;
  niche: string[];
  bio: string | null;
  brandPlan: string | null;
};

export type SelectBusiness = {
  id: string;
  name: string;
  category: string | null;
  cityKey: string;
  ugcEvidence: string;
  ugcCreators: string;
  igHandle: string | null;
};

function describeVideo(video: SelectVideo, index: number): string {
  const caption =
    (video.title ?? video.description ?? "")
      .replace(/\s+/g, " ")
      .slice(0, 200) || "(no caption)";
  const tags = video.tags.length
    ? ` | tags: ${video.tags.slice(0, 8).join(", ")}`
    : "";
  const views =
    video.views != null ? ` | ${video.views.toLocaleString()} views` : "";
  return `${index + 1}. id=${video.id} | "${caption}"${tags}${views}`;
}

function describeBusiness(business: SelectBusiness): string {
  const city = getCity(business.cityKey);
  const creators = parseStringArray(business.ugcCreators).slice(0, 3);
  const sponsored = parseUgcEvidence(business.ugcEvidence).some(
    (item) => item.sponsored,
  );
  return [
    `- Name: ${business.name}`,
    business.category && `- Type: ${business.category}`,
    city && `- City: ${city.name}, ${city.region}`,
    creators.length &&
      `- Creators who already posted about them: ${creators.map((h) => `@${h}`).join(", ")}${sponsored ? " (some paid or gifted)" : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildPrompt(input: {
  creator: SelectCreator;
  business: SelectBusiness | null;
  videos: SelectVideo[];
  matched: number;
}): string {
  const { creator, business, videos, matched } = input;
  return `You're helping a UGC creator choose which of their videos to show a local business in a pitch portfolio.

Pick 4-6 videos that best fit the business. Use the captions, tags and topics to decide (this is about relevance, not just the numbers):
- rank a video highest if it's clearly about THIS business, its food/category, or the same neighbourhood/city;
- otherwise prefer the creator's strongest videos in a related vertical;
- keep a sensible mix and avoid near-duplicate clips;
- only use ids that appear in the list below — never invent an id.

Business:
${business ? describeBusiness(business) : "- Not specified (pick the creator's strongest, most representative videos)"}

Creator:
- Name: ${creator.name ?? "the creator"}
${creator.niche.length ? `- Niche: ${creator.niche.join(", ")}` : ""}
${creator.bio ? `- Bio: ${creator.bio.replace(/\s+/g, " ").slice(0, 300)}` : ""}
${creator.brandPlan ? `- Where they're taking their content: ${creator.brandPlan.replace(/\s+/g, " ").slice(0, 400)}` : ""}
${matched ? `- ${matched} of these videos mention or relate to the business.` : ""}

Videos (newest/best first):
${videos.map(describeVideo).join("\n")}

Reply with ONLY JSON: {"itemIds": ["<id>", ...]}`;
}

/** Video ids ranked by business relevance, then the rest (capped). */
function candidatesFor(
  videos: SelectVideo[],
  business: SelectBusiness | null,
): SelectVideo[] {
  if (!business) return videos.slice(0, MAX_CANDIDATES);
  const scored = videos.map((video) => ({
    video,
    score: businessMatchScore(video, business),
  }));
  const matched = scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const rest = scored.filter((entry) => entry.score === 0);
  return [...matched, ...rest]
    .slice(0, MAX_CANDIDATES)
    .map((entry) => entry.video);
}

export async function selectPitchVideos(input: {
  creator: SelectCreator;
  business: SelectBusiness | null;
  videos: SelectVideo[];
  onStep?: (label: string) => void;
}): Promise<string[]> {
  const { creator, business, videos } = input;
  if (!videos.length) return [];

  const step = (label: string) => {
    try {
      input.onStep?.(label);
    } catch {
      // progress is best-effort
    }
  };

  const candidates = candidatesFor(videos, business);
  const matched = business
    ? videos.filter((video) => businessMatchScore(video, business) > 0).length
    : 0;

  const fallback = () =>
    recommendIds(
      videos,
      business?.id,
      business
        ? [
            {
              id: business.id,
              name: business.name,
              igHandle: business.igHandle,
            },
          ]
        : undefined,
      MAX_PICKS,
    );

  step(`Reading ${candidates.length} of your video captions`);
  step(`Picking clips that fit ${business?.name ?? "your pitch"}`);
  try {
    const text = await runAgentPrompt(
      buildPrompt({ creator, business, videos: candidates, matched }),
      SELECT_TIMEOUT_MS,
    );
    const parsed = extractJson(text, selectionSchema);
    const known = new Set(candidates.map((video) => video.id));
    const picks = (parsed?.itemIds ?? [])
      .filter((id) => known.has(id))
      .slice(0, MAX_PICKS);
    if (picks.length) {
      // A portfolio with one clip looks thin; top up from the fallback ranking.
      if (picks.length < MIN_PICKS) {
        const chosen = new Set(picks);
        for (const id of fallback()) {
          if (picks.length >= MIN_PICKS) break;
          if (!chosen.has(id)) {
            chosen.add(id);
            picks.push(id);
          }
        }
      }
      step(
        `Picked ${picks.length} clip${picks.length > 1 ? "s" : ""} for ${business?.name ?? "your pitch"}`,
      );
      return picks;
    }
    step("No clear match, using your strongest clips");
  } catch {
    step("The assistant was unavailable, using your strongest clips");
  }
  return fallback();
}
