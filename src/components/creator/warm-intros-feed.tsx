"use client";

import { FollowerSync } from "~/components/creator/follower-sync";
import {
  RankingNote,
  WarmIntroCard,
} from "~/components/creator/warm-intro-card";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";
import {
  WarmIntroListSkeleton,
  WarmIntrosFeedSkeleton,
} from "~/components/creator/intro-skeletons";

/** Followers/mutuals who already made content for a brand, with an agent-written intro. */
export function WarmIntrosFeed() {
  const suggestions = api.connection.suggestions.useQuery(undefined, {
    // Poll while the ranking agent curates the list in the background.
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.rankingPending) ? 3000 : false,
  });

  // Shares FollowerSync's query, so the feed can appear all at once.
  const followers = api.connection.followerStatus.useQuery();

  if (suggestions.isLoading || followers.isLoading) {
    return <WarmIntrosFeedSkeleton />;
  }
  const items = suggestions.data ?? [];

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <FollowerSync compact />
        <Card className="p-6">
          <p className="text-ink max-w-prose text-sm font-bold">
            None of your followers or mutuals have worked with a brand we know
            about yet. Import your TikTok followers or add the creators you
            follow back, and we&apos;ll tell you when one of them has posted for
            a brand.
          </p>
          <BrutalButton
            href="/creator/intros"
            size="sm"
            variant="primary"
            className="mt-4 w-fit"
          >
            Add Mutuals
          </BrutalButton>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <FollowerSync compact />
      {items.some((item) => item.rankingPending) ? (
        // The first ranking reorders and filters the list; hold the cards.
        <>
          <RankingNote />
          <WarmIntroListSkeleton />
        </>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <li key={item.id}>
              <WarmIntroCard item={item} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
