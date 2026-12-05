"use client";

import { FollowerSync } from "~/components/creator/follower-sync";
import { IntroDraft } from "~/components/creator/intro-draft";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";
import { SkeletonList } from "~/components/ui/loaders";

/** Followers/mutuals who already made content for a brand, with an agent-written intro. */
export function WarmIntrosFeed() {
  const suggestions = api.connection.suggestions.useQuery();

  if (suggestions.isLoading) {
    return (
      <SkeletonList label="Checking your mutuals" className="md:grid-cols-2" />
    );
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
      <ul className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.id}>
            <Card className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-ink text-xl font-black">
                    {item.businessName ?? item.businessHandle}
                  </p>
                  <p className="text-cool-sky-200 text-sm">
                    {item.relation === "MUTUAL"
                      ? "Your mutual"
                      : "Your follower"}{" "}
                    <span className="text-ink font-bold">{item.mutual}</span>{" "}
                    made content for them.
                  </p>
                </div>
                <Badge tone={item.stage === "ACTIVE" ? "rose" : "snow"}>
                  {item.stage === "ACTIVE" ? "Recent" : "Past"}
                </Badge>
              </div>
              <IntroDraft
                personHandle={item.creatorHandle}
                localBusinessId={item.localBusinessId}
                businessHandle={item.businessHandle}
                initialDraft={item.draft}
              />
              <div className="flex flex-wrap gap-2">
                {item.postUrl && (
                  <BrutalButton href={item.postUrl} size="sm" variant="ghost">
                    See Their Post
                  </BrutalButton>
                )}
                {item.localBusinessId && (
                  <BrutalButton
                    href={`/creator/local-brands/${item.localBusinessId}`}
                    size="sm"
                    variant="ghost"
                  >
                    View Brand
                  </BrutalButton>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
