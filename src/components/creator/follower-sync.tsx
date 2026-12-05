"use client";

import { useEffect, useRef } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { ScrapeProgress } from "~/components/ui/loaders";
import { api } from "~/trpc/react";

/**
 * Imports the creator's TikTok followers so warm intros can match followers
 * who already made content for a brand. Runs as a background job; polls while
 * it's running and refreshes the intro list when it finishes.
 */
export function FollowerSync({ compact = false }: { compact?: boolean }) {
  const utils = api.useUtils();
  const status = api.connection.followerStatus.useQuery(undefined, {
    refetchInterval: (query) => {
      const job = query.state.data?.job;
      return job && (job.status === "PENDING" || job.status === "RUNNING")
        ? 2000
        : false;
    },
  });
  const sync = api.connection.syncTikTokFollowers.useMutation({
    onSuccess: () => void utils.connection.followerStatus.invalidate(),
  });

  const data = status.data;
  const job = data?.job;
  const running = job?.status === "PENDING" || job?.status === "RUNNING";

  // Refresh intros once a sync we watched finishes.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) {
      void utils.connection.suggestions.invalidate();
      void utils.creator.localBusinesses.invalidate();
    }
    wasRunning.current = running;
  }, [running, utils]);

  if (!data || !data.available) return null;

  const latest = job?.steps.at(-1)?.label;
  const synced = data.followers > 0;

  return (
    <Card className={compact ? "p-5" : "p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-prose">
          <h2 className="text-ink text-lg font-black">Your TikTok Followers</h2>
          <p className="text-cool-sky-200 mt-1 text-sm">
            {synced
              ? `${data.followers.toLocaleString()} followers imported from @${data.handle?.replace(/^@/, "")}. We check them against creators who've posted for local brands.`
              : "Import who follows you on TikTok. If one of them has made content for a brand, they're your warm intro."}
          </p>
        </div>
        {synced && !running ? (
          <Badge tone={data.matched ? "rose" : "snow"}>
            {data.matched
              ? `${data.matched} worked with a brand`
              : "No brand creators yet"}
          </Badge>
        ) : null}
      </div>

      {running ? (
        <ScrapeProgress
          className="mt-4"
          step={job?.status === "PENDING" ? "Queued" : "Importing"}
          meta={latest ?? "Starting…"}
        />
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <BrutalButton
            size="sm"
            variant={synced ? "ghost" : "primary"}
            busy={sync.isPending}
            disabled={!data.handle}
            onClick={() => sync.mutate()}
          >
            {synced ? "Re-Sync Followers" : "Import My TikTok Followers"}
          </BrutalButton>
          {!data.handle ? (
            <span className="text-cool-sky-300 text-xs font-bold">
              Add your TikTok handle on your profile first.
            </span>
          ) : null}
          {job?.status === "FAILED" ? (
            <span className="text-rose-kiss-300 text-xs font-bold">
              Import failed: {job.error ?? "unknown error"}
            </span>
          ) : null}
          {sync.error ? (
            <span className="text-rose-kiss-300 text-xs font-bold">
              {sync.error.message}
            </span>
          ) : null}
        </div>
      )}
    </Card>
  );
}
