"use client";

import { useState } from "react";

import { FollowerSync } from "~/components/creator/follower-sync";
import {
  IntrosPageSkeleton,
  WarmIntroListSkeleton,
} from "~/components/creator/intro-skeletons";
import {
  RankingNote,
  WarmIntroCard,
} from "~/components/creator/warm-intro-card";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";

export function IntrosClient() {
  const utils = api.useUtils();
  const connections = api.connection.list.useQuery();
  const suggestions = api.connection.suggestions.useQuery(undefined, {
    // Poll while the ranking agent curates the list in the background.
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.rankingPending) ? 3000 : false,
  });

  const add = api.connection.add.useMutation({
    onSuccess: () => {
      setHandle("");
      void utils.connection.list.invalidate();
      void utils.connection.suggestions.invalidate();
    },
  });
  const remove = api.connection.remove.useMutation({
    onSuccess: () => {
      void utils.connection.list.invalidate();
      void utils.connection.suggestions.invalidate();
    },
  });

  const [handle, setHandle] = useState("");
  // Shares FollowerSync's query, so the page can wait for it too.
  const followers = api.connection.followerStatus.useQuery();

  // Show the page all at once: same-size skeletons until every card has data.
  if (connections.isLoading || suggestions.isLoading || followers.isLoading) {
    return <IntrosPageSkeleton />;
  }
  // The first ranking reorders and filters the list, so hold the cards until it's done.
  const ranking = suggestions.data?.some((item) => item.rankingPending);

  return (
    <div className="flex flex-col gap-8">
      <FollowerSync />

      <Card className="p-6">
        <h2 className="text-ink text-lg font-black">Your Mutuals</h2>
        <p className="text-cool-sky-200 mt-1 text-sm">
          Creators you follow who follow you back. Add their handles to see
          which brands they&apos;ve made videos for.
        </p>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!handle.trim()) return;
            add.mutate({ otherHandle: handle.trim(), platform: "INSTAGRAM" });
          }}
        >
          <input
            className={fieldClass}
            aria-label="Mutual's handle"
            placeholder="@mutual"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
          />
          <BrutalButton
            type="submit"
            variant="primary"
            className="shrink-0"
            busy={add.isPending}
            disabled={add.isPending}
          >
            Add Mutual
          </BrutalButton>
        </form>

        <ul className="mt-4 flex flex-wrap gap-2">
          {connections.data?.map((connection) => (
            <li
              key={connection.id}
              className="border-ink bg-bright-snow text-ink shadow-brutal-sm rounded-chunky flex items-center gap-2 border-2 py-1 pr-1 pl-3 text-sm font-bold"
            >
              {connection.displayName ?? connection.otherHandle}
              {connection.isMutual ? null : (
                <span className="text-cool-sky-300 font-semibold">
                  · not mutual yet
                </span>
              )}
              <button
                type="button"
                onClick={() => remove.mutate({ id: connection.id })}
                aria-label={`Remove ${connection.otherHandle}`}
                disabled={remove.isPending && remove.variables?.id === connection.id}
                className="border-ink text-ink hover:bg-rose-kiss-500 focus-visible:outline-ink relative grid h-8 w-8 place-items-center rounded-md border-2 transition-colors before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-3 focus-visible:outline-offset-2 disabled:opacity-50"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3 w-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
          {!connections.data?.length ? (
            <li className="text-cool-sky-300 text-sm">No mutuals yet.</li>
          ) : null}
        </ul>
      </Card>

      <section aria-labelledby="intro-opportunities" className="flex flex-col gap-4">
        <h2 id="intro-opportunities" className="text-ink text-lg font-black">
          Brands Your Mutuals Worked With
        </h2>
        <p className="text-cool-sky-200 mt-1 text-sm">
          People in your circle who already worked with these local businesses,
          best fit for you first.
        </p>
        {ranking && <RankingNote />}
        <div className="mt-4 flex flex-col gap-4">
          {ranking ? (
            <WarmIntroListSkeleton />
          ) : suggestions.data?.length ? (
            suggestions.data.map((suggestion) => (
              <WarmIntroCard key={suggestion.id} item={suggestion} />
            ))
          ) : (
            <p className="text-cool-sky-300 text-sm">
              Import your TikTok followers or add a mutual who has worked with a
              local brand to see suggestions.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
