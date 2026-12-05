"use client";

import { businessVideos, statusBadge } from "~/components/creator/local-brands";
import { PitchComposer } from "~/components/creator/pitch-composer";
import {
  UgcVideoTile,
  VideoModal,
  useVideoModal,
} from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { SectionHeading } from "~/components/ui/section-heading";
import { api } from "~/trpc/react";
import { SkeletonList } from "~/components/ui/loaders";

/** A local business and every creator video we found for it. */
export function LocalBrandDetail({ id }: { id: string }) {
  const { playing, play, close } = useVideoModal();
  const query = api.creator.localBusiness.useQuery({ id });

  if (query.isLoading) return <SkeletonList count={2} label="Loading brand" />;
  if (!query.data)
    return <p className="text-ink text-sm font-bold">Business not found.</p>;

  const business = query.data;
  const videos = businessVideos(business);
  const badge = statusBadge(business.ugcStatus, business.platformVideos.length);

  return (
    <div className="flex flex-col gap-8">
      <SectionHeading
        eyebrow={business.address ?? undefined}
        title={business.name}
        subtitle={
          // The stored note ends with scan diagnostics ("· 4 non-creator
          // accounts ignored (llm)"); creators only see the summary.
          business.note?.split(" · ")[0] ?? undefined
        }
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to Dashboard
          </BrutalButton>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Badge tone={badge.tone}>{badge.label}</Badge>
        {business.igHandle && (
          <BrutalButton
            href={`https://www.instagram.com/${business.igHandle}/`}
            size="sm"
            variant="ghost"
          >
            Instagram @{business.igHandle}
          </BrutalButton>
        )}
        {business.tiktokHandle && (
          <BrutalButton
            href={`https://www.tiktok.com/@${business.tiktokHandle}`}
            size="sm"
            variant="ghost"
          >
            TikTok @{business.tiktokHandle}
          </BrutalButton>
        )}
        {business.websiteUrl && (
          <BrutalButton href={business.websiteUrl} size="sm" variant="ghost">
            Website
          </BrutalButton>
        )}
      </div>

      <PitchComposer
        businessId={business.id}
        businessName={business.name}
        tiktokHandle={business.tiktokHandle}
      />

      <Card className="p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-ink text-xl font-black">
            Videos creators made for them
          </h2>
          <span className="text-cool-sky-300 text-sm font-bold">
            {videos.length} video{videos.length === 1 ? "" : "s"}
          </span>
        </div>
        {videos.length === 0 ? (
          <p className="text-cool-sky-200 mt-3 text-sm">
            No creator videos found yet.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => (
              <UgcVideoTile key={video.key} video={video} onPlay={play} />
            ))}
          </div>
        )}
      </Card>

      <VideoModal video={playing} onClose={close} />
    </div>
  );
}
