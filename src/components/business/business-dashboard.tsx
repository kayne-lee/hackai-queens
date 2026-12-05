"use client";

import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";

export function BusinessDashboard() {
  const profile = api.business.getProfile.useQuery();
  const matches = api.business.listMatches.useQuery();
  const status = api.business.discoveryStatus.useQuery(undefined, {
    refetchInterval: 3000,
  });

  const start = api.business.startDiscovery.useMutation({
    onSuccess: () => {
      void status.refetch();
      void matches.refetch();
    },
  });
  const updateStatus = api.business.updateMatchStatus.useMutation({
    onSuccess: () => void matches.refetch(),
  });
  const addAnswer = api.business.addAnswer.useMutation();

  const [question, setQuestion] = useState("");

  const isIncomplete = !profile.data?.category && !profile.data?.websiteUrl;

  return (
    <div className="flex flex-col gap-8">
      <GlassCard
        brutal
        className="flex flex-wrap items-center justify-between gap-4 p-6"
      >
        <div>
          <h2 className="text-xl font-black text-ink">
            {profile.data?.name ?? "Your business"}
          </h2>
          <p className="text-sm text-cool-sky-200">
            {profile.data?.category ?? "Add your category"}
            {profile.data?.city ? ` · ${profile.data.city}` : ""}
            {profile.data?.budgetMax
              ? ` · up to $${profile.data.budgetMax}/post`
              : ""}
          </p>
          {profile.data?.summary?.summary ? (
            <p className="mt-2 max-w-2xl text-sm text-cool-sky-300">
              {profile.data.summary.summary}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <BrutalButton
            href="/business/onboarding"
            variant="ghost"
            size="sm"
          >
            {isIncomplete ? "Finish onboarding" : "Edit business"}
          </BrutalButton>
          <BrutalButton
            type="button"
            variant="primary"
            size="sm"
            onClick={() => start.mutate()}
            disabled={start.isPending || isIncomplete}
          >
            {start.isPending ? "Starting…" : "Find creators"}
          </BrutalButton>
        </div>
      </GlassCard>

      {status.data?.running ? (
        <p className="rounded-xl border-2 border-ink bg-royal-gold-900 px-4 py-3 text-sm font-medium text-royal-gold-100 shadow-brutal-sm">
          Discovery is running — scraping, summarising and ranking creators…
        </p>
      ) : null}

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-ink">Matched creators</h3>
          <span className="text-sm font-medium text-cool-sky-300">
            {matches.data?.length ?? 0} matches
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {matches.data?.length ? (
            matches.data.map((match) => (
              <GlassCard key={match.id} brutal className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-ink">
                      {match.creator.name}
                    </h4>
                    <p className="text-xs text-cool-sky-300">
                      {match.creator.handleIg ??
                        match.creator.handleTiktok ??
                        "no handle"}
                      {match.creator.city ? ` · ${match.creator.city}` : ""}
                    </p>
                  </div>
                  <Badge tone="gold">{Math.round(match.score * 100)}%</Badge>
                </div>

                <p className="mt-3 flex-1 text-sm text-cool-sky-200">
                  {match.reason}
                </p>

                <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium text-cool-sky-300">
                  <span>
                    {match.creator.followerCount?.toLocaleString() ?? "—"}{" "}
                    followers
                  </span>
                  <span>
                    {match.creator.avgViews?.toLocaleString() ?? "—"} avg views
                  </span>
                  <span>{match.creator.portfolioCount} portfolio items</span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Badge tone="ink">{match.status}</Badge>
                  <BrutalButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      updateStatus.mutate({ id: match.id, status: "CONTACTED" })
                    }
                  >
                    Mark contacted
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      updateStatus.mutate({ id: match.id, status: "DECLINED" })
                    }
                  >
                    Decline
                  </BrutalButton>
                </div>
              </GlassCard>
            ))
          ) : (
            <p className="text-sm text-cool-sky-300">
              No matches yet. Finish onboarding and press “Find creators”.
            </p>
          )}
        </div>
      </section>

      <GlassCard brutal className="p-6">
        <h3 className="text-lg font-black text-ink">Ask for a better match</h3>
        <p className="mt-1 text-sm text-cool-sky-200">
          Tell us more about the creator you want, and we&apos;ll re-rank.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!question.trim()) return;
            await addAnswer.mutateAsync({
              question: "What else are you looking for?",
              answer: question.trim(),
            });
            setQuestion("");
            start.mutate();
          }}
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. someone who films recipe videos"
            className="w-full rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-medium text-ink shadow-brutal-sm outline-none transition placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40"
          />
          <BrutalButton type="submit" variant="primary" className="shrink-0">
            Re-rank
          </BrutalButton>
        </form>
      </GlassCard>
    </div>
  );
}
