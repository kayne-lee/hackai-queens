"use client";

import { businessVideos, statusBadge } from "~/components/creator/local-brands";
import { UgcVideoTile, VideoModal, useVideoModal } from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { SectionHeading } from "~/components/ui/section-heading";
import { api } from "~/trpc/react";

/** A local business and every creator video we found for it. */
export function LocalBrandDetail({ id }: { id: string }) {
  const { playing, play, close } = useVideoModal();
  const query = api.creator.localBusiness.useQuery({ id });

  if (query.isLoading) return <p className="text-sm font-bold text-cool-sky-300">Loading…</p>;
  if (!query.data) return <p className="text-sm font-bold text-ink">Business not found.</p>;

  const business = query.data;
  const videos = businessVideos(business);
  const badge = statusBadge(business.ugcStatus, business.platformVideos.length);

  return (
    <div className="flex flex-col gap-8">
      <SectionHeading
        eyebrow={business.address ?? undefined}
        title={business.name}
        subtitle={business.note ?? undefined}
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to dashboard
          </BrutalButton>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Badge tone={badge.tone}>{badge.label}</Badge>
        {business.igHandle && (
          <BrutalButton href={`https://www.instagram.com/${business.igHandle}/`} size="sm" variant="ghost">
            Instagram @{business.igHandle}
          </BrutalButton>
        )}
        {business.tiktokHandle && (
          <BrutalButton href={`https://www.tiktok.com/@${business.tiktokHandle}`} size="sm" variant="ghost">
            TikTok @{business.tiktokHandle}
          </BrutalButton>
        )}
        {business.websiteUrl && (
          <BrutalButton href={business.websiteUrl} size="sm" variant="ghost">
            Website
          </BrutalButton>
        )}
        <BrutalButton href="/creator/portfolios" size="sm" variant="primary">
          Build a pitch portfolio
        </BrutalButton>
      </div>

      <GlassCard brutal className="p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-black text-ink">Videos creators made for them</h2>
          <span className="text-sm font-bold text-cool-sky-300">
            {videos.length} video{videos.length === 1 ? "" : "s"}
          </span>
        </div>
        {videos.length === 0 ? (
          <p className="mt-3 text-sm text-cool-sky-200">No creator videos found yet.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => (
              <UgcVideoTile key={video.key} video={video} onPlay={play} />
            ))}
          </div>
        )}
      </GlassCard>

      <VideoModal video={playing} onClose={close} />
    </div>
  );
}
