"use client";

import Link from "next/link";

import {
  FollowUp,
  PitchStatusBadge,
  StatusControl,
  pitchTimeline,
} from "~/components/creator/pitch-ui";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { SkeletonList } from "~/components/ui/loaders";
import { CHANNEL_LABEL, CLOSED, OFFER_LABEL, type PitchOffer } from "~/lib/pitch";
import { api } from "~/trpc/react";

/**
 * The creator's cold pitches to local brands: what's waiting, what needs a
 * follow-up, and buttons to move each one along. Recommendations only; the
 * creator sends every message themselves.
 */
export function PitchesFeed({ onBrowse }: { onBrowse?: () => void }) {
  const query = api.pitch.list.useQuery();

  if (query.isLoading) return <SkeletonList count={2} label="Loading your pitches" />;
  const pitches = query.data?.pitches ?? [];

  if (pitches.length === 0) {
    return (
      <Card className="flex flex-col items-start gap-3 p-6">
        <p className="text-ink text-sm font-bold">
          No pitches yet. Pick a local brand, and we&apos;ll draft the message, find their email and track
          when they open your link.
        </p>
        <BrutalButton size="sm" onClick={onBrowse}>
          Browse Local Brands
        </BrutalButton>
      </Card>
    );
  }

  const open = pitches.filter((p) => !CLOSED.includes(p.status));
  const closed = pitches.filter((p) => CLOSED.includes(p.status));

  const row = (pitch: (typeof pitches)[number]) => {
    const href = `/creator/local-brands/${pitch.localBusinessId}#pitch`;
    return (
      <li key={pitch.id}>
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={href} className="text-ink text-lg font-black hover:underline">
                {pitch.businessName}
              </Link>
              <p className="text-cool-sky-200 text-sm">{pitchTimeline(pitch)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <PitchStatusBadge status={pitch.status} />
              <Badge tone="snow">{CHANNEL_LABEL[pitch.channel]}</Badge>
              <Badge tone="snow">{OFFER_LABEL[pitch.offer as PitchOffer] ?? pitch.offer}</Badge>
            </div>
          </div>
          <FollowUp pitch={pitch} />
          {pitch.status === "DRAFT" ? (
            <div>
              <BrutalButton href={href} size="sm">
                Finish and Send
              </BrutalButton>
            </div>
          ) : (
            <StatusControl pitch={pitch} />
          )}
        </Card>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {open.length > 0 && <ul className="flex flex-col gap-4">{open.map(row)}</ul>}
      {closed.length > 0 && (
        <details className="group" open={open.length === 0}>
          <summary className="text-ink cursor-pointer text-sm font-black">
            Closed ({closed.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-4">{closed.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
