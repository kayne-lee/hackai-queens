import { z } from "zod";

import { parseJson, stringifyJson, type JobProgressStep } from "~/lib/json";
import { db } from "~/server/db";
import { syncTikTokFollowers } from "~/server/connections/tiktok-followers";
import { discoverCity } from "~/server/discovery";
import type { ProgressUpdate } from "~/server/opencode/client";
import { generatePitchPortfolio } from "~/server/pitches/portfolio";
import { scraperService } from "~/server/scrape";
import { importTikTokVideos } from "~/server/scrape/import-videos";
import type { JobType } from "./queue";

type Payload = Record<string, unknown>;
type HandlerContext = {
  jobId: string;
  onProgress: (update: ProgressUpdate) => void;
};
type Handler = (payload: Payload, ctx: HandlerContext) => Promise<unknown>;

const zPayload = z.record(z.string(), z.unknown());

/** Read a string payload field without stringifying arbitrary objects. */
function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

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

const handlers: Record<JobType, Handler> = {
  SYNC_TIKTOK_FOLLOWERS: (payload, ctx) =>
    syncTikTokFollowers(asString(payload.creatorId), {
      onProgress: ctx.onProgress,
    }),

  DISCOVER_LOCAL_BUSINESSES: (payload, ctx) =>
    discoverCity(asString(payload.cityKey), {
      limit: typeof payload.limit === "number" ? payload.limit : undefined,
      force: payload.force === true,
      onProgress: ctx.onProgress,
    }),

  SCRAPE_INSTAGRAM: (payload, ctx) =>
    scraperService.instagram(asString(payload.handle), {
      onProgress: ctx.onProgress,
    }),

  SCRAPE_TIKTOK: (payload, ctx) =>
    scraperService.tiktok(asString(payload.handle), {
      onProgress: ctx.onProgress,
    }),

  SCRAPE_WEBSITE: (payload, ctx) =>
    scraperService.website(asString(payload.url), {
      onProgress: ctx.onProgress,
    }),

  PARSE_FILE: (payload, ctx) =>
    scraperService.file(
      {
        url: asString(payload.url),
        kind: payload.kind === "IMAGE" ? "IMAGE" : "PDF",
      },
      { onProgress: ctx.onProgress },
    ),

  IMPORT_TIKTOK_VIDEOS: async (payload, ctx) => {
    const creatorId = asString(payload.creatorId);
    const handle = asString(payload.handle);
    if (!creatorId || !handle) {
      throw new Error("IMPORT_TIKTOK_VIDEOS needs a creatorId and a handle.");
    }

    const result = await scraperService.tiktok(handle, {
      maxPosts: 100,
      onProgress: ctx.onProgress,
    });

    const posts = (result.posts ?? []).filter((post) => Boolean(post.url));
    const counts = await importTikTokVideos(
      db,
      creatorId,
      posts.map((post) => ({
        url: post.url!,
        thumbnailUrl: post.thumbnail,
        title: (post.caption ?? "").slice(0, 160) || undefined,
        caption: post.caption,
        tags: post.taggedHandles?.map((tag) => tag.replace(/^@/, "")),
        views: post.views,
        likes: post.likes,
        shares: post.shares,
        postedAt: post.postedAt,
      })),
      {
        followerCount: result.followerCount,
        followingCount: result.followingCount,
        avgViews: result.avgViews,
        totalVideos: result.totalVideos,
        totalLikes: result.totalLikes,
      },
    );

    // Onboarding blocks on a successful import: treat "nothing came back" as a
    // failure so the UI can offer a retry instead of silently finishing.
    if (counts.imported + counts.updated === 0) {
      throw new Error(result.note ?? "No videos were imported from TikTok.");
    }

    return {
      ...counts,
      degraded: result.degraded ?? false,
      note: result.note,
    };
  },

  GENERATE_PITCH_PORTFOLIO: async (payload, ctx) => {
    const pitchId = asString(payload.pitchId);
    if (!pitchId) {
      throw new Error("GENERATE_PITCH_PORTFOLIO needs a pitchId.");
    }
    return generatePitchPortfolio(pitchId, (label) =>
      ctx.onProgress({ steps: [{ at: Date.now(), label, kind: "info" }] }),
    );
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
