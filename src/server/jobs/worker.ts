import { z } from "zod";

import {
  businessSummarySchema,
  extractJson,
  parseJson,
  parseStringArray,
  stringifyJson,
  type BusinessSummary,
  type JobProgressStep,
} from "~/lib/json";
import { db } from "~/server/db";
import { discoverCity } from "~/server/discovery";
import {
  runAgentPromptStream,
  type ProgressUpdate,
} from "~/server/opencode/client";
import { scraperService } from "~/server/scrape";
import type { JobType } from "./queue";

type Payload = Record<string, unknown>;
type HandlerContext = {
  jobId: string;
  onProgress: (update: ProgressUpdate) => void;
};
type Handler = (payload: Payload, ctx: HandlerContext) => Promise<unknown>;

const zPayload = z.record(z.string(), z.unknown());

const PROGRESS_FLUSH_MS = 1_500;
const MAX_PROGRESS_STEPS = 80;

/**
 * Accumulates progress steps and persists them to `Job.progress`, throttled to
 * at most one write per ~1.5s. Every write is best-effort: a failed progress
 * update must never fail the job itself.
 */
function createJobProgressWriter(jobId: string) {
  const steps: JobProgressStep[] = [];
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastWrite = 0;
  let chain: Promise<void> = Promise.resolve();

  const flush = (): Promise<void> => {
    if (!dirty) return chain;
    dirty = false;
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }

    const payload = stringifyJson({ steps: [...steps], updatedAt: Date.now() });
    chain = chain.then(async () => {
      try {
        await db.job.update({
          where: { id: jobId },
          data: { progress: payload },
        });
      } catch {
        // Progress is advisory; ignore write failures.
      } finally {
        lastWrite = Date.now();
      }
    });
    return chain;
  };

  const schedule = () => {
    if (timer) return;
    const delay = Math.max(0, PROGRESS_FLUSH_MS - (Date.now() - lastWrite));
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, delay);
  };

  const add = (step: JobProgressStep) => {
    steps.push(step);
    if (steps.length > MAX_PROGRESS_STEPS) {
      steps.splice(0, steps.length - MAX_PROGRESS_STEPS);
    }
    dirty = true;
    schedule();
  };

  const push = (update: ProgressUpdate) => {
    for (const step of update.steps) add(step);
  };

  return { push, add, flush };
}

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
  DISCOVER_LOCAL_BUSINESSES: (payload, ctx) =>
    discoverCity(typeof payload.cityKey === "string" ? payload.cityKey : "", {
      limit: typeof payload.limit === "number" ? payload.limit : undefined,
      force: payload.force === true,
      onProgress: ctx.onProgress,
    }),

  SCRAPE_INSTAGRAM: (payload, ctx) =>
    scraperService.instagram(String(payload.handle ?? ""), {
      onProgress: ctx.onProgress,
    }),

  SCRAPE_TIKTOK: (payload, ctx) =>
    scraperService.tiktok(String(payload.handle ?? ""), {
      onProgress: ctx.onProgress,
    }),

  SCRAPE_WEBSITE: (payload, ctx) =>
    scraperService.website(String(payload.url ?? ""), {
      onProgress: ctx.onProgress,
    }),

  PARSE_FILE: (payload, ctx) =>
    scraperService.file(
      {
        url: String(payload.url ?? ""),
        kind: payload.kind === "IMAGE" ? "IMAGE" : "PDF",
      },
      { onProgress: ctx.onProgress },
    ),

  SUMMARIZE_BUSINESS: async (payload, ctx) => {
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
      const text = await runAgentPromptStream(summarizePrompt(business), {
        onProgress: ctx.onProgress,
      });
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

  GENERATE_MATCHES: async (payload, ctx) => {
    const businessId = String(payload.businessId ?? "");
    const business = await db.businessProfile.findUnique({
      where: { id: businessId },
    });
    if (!business) throw new Error("Business not found");

    ctx.onProgress({
      steps: [
        {
          at: Date.now(),
          label: "Ranking creators by niche and location",
          kind: "info",
        },
      ],
      updatedAt: Date.now(),
    });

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

    ctx.onProgress({
      steps: [
        {
          at: Date.now(),
          label: `Ranked ${ranked.length} creator${ranked.length === 1 ? "" : "s"}`,
          kind: "result",
        },
      ],
      updatedAt: Date.now(),
    });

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
    const progress = createJobProgressWriter(job.id);

    try {
      if (!handler) {
        throw new Error(`No handler registered for job type "${job.type}"`);
      }
      const result = await handler(payload, {
        jobId: job.id,
        onProgress: progress.push,
      });
      progress.add({
        at: Date.now(),
        label: "Job completed",
        kind: "result",
      });
      await progress.flush();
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
      const message = error instanceof Error ? error.message : String(error);
      progress.add({
        at: Date.now(),
        label: `Job failed: ${message}`.slice(0, 200),
        kind: "result",
      });
      await progress.flush();
      await db.job.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          error: message,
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
