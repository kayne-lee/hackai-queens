import { z } from "zod";

import {
  businessSummarySchema,
  extractJson,
  parseJson,
  parseStringArray,
  stringifyJson,
  type BusinessSummary,
} from "~/lib/json";
import { db } from "~/server/db";
import { runAgentPrompt } from "~/server/opencode/client";
import { scraperService } from "~/server/scrape";
import type { JobType } from "./queue";

type Payload = Record<string, unknown>;
type Handler = (payload: Payload) => Promise<unknown>;

const zPayload = z.record(z.string(), z.unknown());

function summarizePrompt(business: {
  name: string;
  category: string | null;
  city: string | null;
  igHandle: string | null;
  websiteUrl: string | null;
  answers: { question: string; answer: string }[];
}): string {
  const qa = business.answers
    .map((a) => `Q: ${a.question}\nA: ${a.answer}`)
    .join("\n");
  return `You are analysing a local business for a UGC creator marketplace.
Business: ${business.name}
Category: ${business.category ?? "unknown"}
City: ${business.city ?? "unknown"}
Instagram: ${business.igHandle ?? "n/a"}
Website: ${business.websiteUrl ?? "n/a"}
Questionnaire:
${qa || "(none)"}

Summarise: the business type, the kinds of content they likely post, any past creator
partnerships you can infer, their tone, and the type of UGC creator they need.
Respond with ONLY JSON: {"summary":string,"category":string,"contentTypes":string[],"pastPartnerships":string[],"tone":string,"targetCreator":string}`;
}

function distanceKm(
  lat1?: number | null,
  lng1?: number | null,
  lat2?: number | null,
  lng2?: number | null,
): number | null {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const handlers: Record<JobType, Handler> = {
  SCRAPE_INSTAGRAM: (payload) =>
    scraperService.instagram(String(payload.handle ?? "")),

  SCRAPE_TIKTOK: (payload) =>
    scraperService.tiktok(String(payload.handle ?? "")),

  SCRAPE_WEBSITE: (payload) =>
    scraperService.website(String(payload.url ?? "")),

  PARSE_FILE: (payload) =>
    scraperService.file({
      url: String(payload.url ?? ""),
      kind: payload.kind === "IMAGE" ? "IMAGE" : "PDF",
    }),

  SUMMARIZE_BUSINESS: async (payload) => {
    const businessId = String(payload.businessId ?? "");
    const business = await db.businessProfile.findUnique({
      where: { id: businessId },
      include: { answers: true },
    });
    if (!business) throw new Error("Business not found");

    const fallback: BusinessSummary = {
      summary: `${business.name} is a ${business.category ?? "local"} business${
        business.city ? ` in ${business.city}` : ""
      }.`,
      category: business.category ?? undefined,
    };

    let summary = fallback;
    try {
      const text = await runAgentPrompt(summarizePrompt(business));
      const parsed = extractJson(text, businessSummarySchema);
      if (parsed) summary = { ...fallback, ...parsed };
    } catch {
      // keep the heuristic fallback
    }

    await db.businessProfile.update({
      where: { id: businessId },
      data: { summary: stringifyJson(summary) },
    });
    return summary;
  },

  GENERATE_MATCHES: async (payload) => {
    const businessId = String(payload.businessId ?? "");
    const business = await db.businessProfile.findUnique({
      where: { id: businessId },
    });
    if (!business) throw new Error("Business not found");

    const answers = await db.businessAnswer.findMany({
      where: { businessId },
    });
    const creatorProfiles = await db.creatorProfile.findMany({ take: 100 });

    const haystack = [
      business.category ?? "",
      business.city ?? "",
      ...answers.map((a) => a.answer),
    ]
      .join(" ")
      .toLowerCase();

    const ranked = creatorProfiles.map((creator) => {
      const niche = parseStringArray(creator.niche);
      const nicheMatch = niche.some((tag) =>
        haystack.includes(tag.toLowerCase()),
      );
      const sameCity =
        Boolean(creator.city) &&
        Boolean(business.city) &&
        creator.city?.toLowerCase() === business.city?.toLowerCase();
      const distance = distanceKm(
        business.lat,
        business.lng,
        creator.lat,
        creator.lng,
      );

      let score = 0.4;
      if (nicheMatch) score += 0.3;
      if (sameCity) score += 0.15;
      if (distance != null) score += Math.max(0, 0.15 - distance / 200);

      const reason = nicheMatch
        ? `Their ${niche.join(", ")} content matches what you're looking for.`
        : sameCity
          ? "They create content in your city."
          : "General local creator match.";

      return { creatorId: creator.id, score: Math.min(0.99, score), reason };
    });

    ranked.sort((a, b) => b.score - a.score);

    for (const match of ranked) {
      await db.match.upsert({
        where: {
          businessId_creatorId: {
            businessId,
            creatorId: match.creatorId,
          },
        },
        update: { score: match.score, reason: match.reason },
        create: {
          businessId,
          creatorId: match.creatorId,
          score: match.score,
          reason: match.reason,
        },
      });
    }

    return { count: ranked.length };
  },
};

let isProcessing = false;
let timer: ReturnType<typeof setInterval> | undefined;

/** Process a single pending job, if any. Returns true if a job ran. */
export async function processNextJob(): Promise<boolean> {
  if (isProcessing) return false;
  isProcessing = true;

  try {
    const job = await db.job.findFirst({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
    });
    if (!job) return false;

    await db.job.update({
      where: { id: job.id },
      data: {
        status: "RUNNING",
        startedAt: new Date(),
        attempts: { increment: 1 },
      },
    });

    const payload = parseJson<Payload>(job.payload, zPayload, {});
    const handler = handlers[job.type as JobType];

    try {
      if (!handler) {
        throw new Error(`No handler registered for job type "${job.type}"`);
      }
      const result = await handler(payload);
      await db.job.update({
        where: { id: job.id },
        data: {
          status: "DONE",
          result: stringifyJson(result),
          error: null,
          finishedAt: new Date(),
        },
      });
    } catch (error) {
      await db.job.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          error: error instanceof Error ? error.message : String(error),
          finishedAt: new Date(),
        },
      });
    }

    return true;
  } finally {
    isProcessing = false;
  }
}

/** Start the in-process job poller. Safe to call more than once. */
export function startJobWorker(intervalMs = 2500): void {
  if (timer) return;
  timer = setInterval(() => {
    void processNextJob();
  }, intervalMs);
  void processNextJob();
}

export function stopJobWorker(): void {
  if (timer) clearInterval(timer);
  timer = undefined;
}
