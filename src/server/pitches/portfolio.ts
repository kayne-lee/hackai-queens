import { parseStringArray } from "~/lib/json";
import { db } from "~/server/db";
import { enqueueJob } from "~/server/jobs/queue";
import { createTailoredPortfolio } from "~/server/portfolio/generate";
import { selectPitchVideos } from "~/server/pitches/select-videos";

/**
 * The tailored portfolio behind a pitch's tracked link. `pitch.create` queues
 * a `GENERATE_PITCH_PORTFOLIO` job so the link lands on a page built for that
 * business; the creator edits it in the portfolio editor and regenerating
 * updates the same row (so the link never changes).
 *
 * Video selection is agentic (the model reads the creator's captions and picks
 * the best-fitting clips); it falls back to the deterministic name/popularity
 * match, so it never fails. Each step is reported for live UI progress.
 */

/** Mark the pitch as pending and queue its tailored portfolio build. */
export async function enqueuePitchPortfolio(
  pitchId: string,
): Promise<{ jobId: string; queued: boolean }> {
  const pitch = await db.pitch.findUnique({
    where: { id: pitchId },
    select: { id: true, creatorId: true, localBusinessId: true },
  });
  if (!pitch) return { jobId: "", queued: false };

  const job = await enqueueJob("GENERATE_PITCH_PORTFOLIO", {
    creatorId: pitch.creatorId,
    localBusinessId: pitch.localBusinessId,
    pitchId: pitch.id,
  });
  await db.pitch.update({
    where: { id: pitch.id },
    data: { portfolioStatus: "GENERATING", portfolioJobId: job.id },
  });
  return { jobId: job.id, queued: true };
}

/**
 * Build (or rebuild) the tailored portfolio for one pitch and point the
 * tracked link at it. Throws if the pitch is missing so the job FAILS.
 */
export async function generatePitchPortfolio(
  pitchId: string,
  onStep?: (label: string) => void,
): Promise<{ portfolioId: string; slug: string }> {
  const step = (label: string) => {
    try {
      onStep?.(label);
    } catch {
      // progress is best-effort
    }
  };

  const pitch = await db.pitch.findUnique({ where: { id: pitchId } });
  if (!pitch) throw new Error("Pitch not found.");

  const [business, creator] = await Promise.all([
    db.localBusiness.findUnique({ where: { id: pitch.localBusinessId } }),
    db.creatorProfile.findUnique({
      where: { id: pitch.creatorId },
      select: { name: true, niche: true, bio: true, brandPlan: true },
    }),
  ]);
  const brandName = business?.name ?? pitch.businessName;

  step("Loading your videos");
  const items = await db.portfolioItem.findMany({
    where: { creatorId: pitch.creatorId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      type: true,
      url: true,
      thumbnailUrl: true,
      title: true,
      description: true,
      tags: true,
      views: true,
      likes: true,
      shares: true,
      postedAt: true,
      createdAt: true,
    },
  });
  const videos = items.map((item) => ({
    ...item,
    tags: parseStringArray(item.tags),
  }));

  const picks = await selectPitchVideos({
    creator: {
      name: creator?.name ?? null,
      niche: parseStringArray(creator?.niche),
      bio: creator?.bio ?? null,
      brandPlan: creator?.brandPlan ?? null,
    },
    business: business
      ? {
          id: business.id,
          name: business.name,
          category: business.category,
          cityKey: business.cityKey,
          ugcEvidence: business.ugcEvidence,
          ugcCreators: business.ugcCreators,
          igHandle: business.igHandle,
        }
      : null,
    videos,
    onStep: step,
  });

  step("Building your portfolio page");
  const { id, slug } = await createTailoredPortfolio({
    creatorId: pitch.creatorId,
    brandName,
    itemIds: picks,
    templateId: "studio",
    palette: "figma",
    font: "poppins",
    include: { about: true, stats: true, brands: true, contact: true },
    existingPortfolioId: pitch.portfolioId ?? undefined,
  });

  await db.pitch.update({
    where: { id: pitch.id },
    data: {
      portfolioId: id,
      portfolioStatus: "READY",
      linkUrl: `/p/${slug}`,
    },
  });

  step("Your portfolio is ready");
  return { portfolioId: id, slug };
}
