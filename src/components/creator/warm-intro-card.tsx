"use client";

import { IntroDraft } from "~/components/creator/intro-draft";
import {
  UgcVideoTile,
  VideoModal,
  useVideoModal,
} from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";
import { MarkSpinner } from "~/components/ui/loaders";
import { Card } from "~/components/ui/card";
import { api, type RouterOutputs } from "~/trpc/react";

type Suggestion = RouterOutputs["connection"]["suggestions"][number];

/** "Known for" tags from the agent's brand brief (loads lazily, cached). */
function KnownFor({
  localBusinessId,
  initial,
}: {
  localBusinessId: string;
  /** Tags that came with the intro; only fetch when they weren't cached yet. */
  initial: string[] | null;
}) {
  const brief = api.connection.brandBrief.useQuery(
    { localBusinessId },
    { staleTime: Infinity, retry: false, enabled: initial === null },
  );
  const tags = initial ?? brief.data?.knownFor ?? [];
  if (!tags.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-cool-sky-300 text-xs font-bold">Known for</span>
      {tags.map((tag) => (
        <Badge key={tag} tone="gold" className="px-2 py-0.5 text-[11px]">
          {tag}
        </Badge>
      ))}
    </div>
  );
}

/** Shown above the list while the ranking agent curates it. */
export function RankingNote() {
  return (
    <p
      className="text-cool-sky-200 mt-3 flex items-center gap-2 text-xs font-bold"
      aria-live="polite"
    >
      <MarkSpinner size={18} label="Ranking your intros" />
      Ranking your intros by how well they fit you…
    </p>
  );
}

/**
 * A warm intro, kept to the essentials: the brand, what it's known for, the
 * video your follower made for it, and the message to send them.
 */
export function WarmIntroCard({ item }: { item: Suggestion }) {
  const { playing, play, close } = useVideoModal();
  const person = item.creatorHandle.replace(/^@/, "");
  const brandName = item.businessName ?? item.businessHandle;
  const video = item.video;

  return (
    <Card className="relative flex flex-col gap-4 p-5">
      {item.recommended && (
        <span
          className="border-ink bg-go-green text-ink shadow-brutal-sm absolute -top-3 right-4 rotate-[4deg] rounded-full border-2 px-3 py-1 text-xs font-black tracking-wide"
          aria-label="Recommended for you"
        >
          #recommended
        </span>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-ink text-xl font-black">{brandName}</p>
        {item.fit?.reason && (
          <p className="text-rose-kiss-300 -mt-1 text-sm font-bold">
            {item.fit.reason}
          </p>
        )}
        {item.localBusinessId && (
          <KnownFor
            localBusinessId={item.localBusinessId}
            initial={item.knownFor}
          />
        )}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
        {video && (
          <div className="w-28 shrink-0 sm:w-32">
            <UgcVideoTile
              video={{
                key: video.url ?? item.id,
                url: video.url,
                thumbnail: video.thumbnail,
                handle: person,
                name: item.personName,
                caption: video.caption,
                views: video.views,
              }}
              onPlay={play}
              size="sm"
            />
          </div>
        )}
        {/* Stretches to the video tile's height; the message box fills it. */}
        <div className="flex min-w-0 flex-1 flex-col">
          <IntroDraft
            personHandle={item.creatorHandle}
            localBusinessId={item.localBusinessId}
            businessHandle={item.businessHandle}
            initialDraft={item.draft}
          />
        </div>
      </div>

      <VideoModal video={playing} onClose={close} />
    </Card>
  );
}
