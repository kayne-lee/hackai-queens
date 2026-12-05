"use client";

import Link from "next/link";
import { useState } from "react";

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
      <section className="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
        <div>
          <h2 className="text-xl font-semibold text-cool-sky-100">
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
          <Link
            href="/business/onboarding"
            className="rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-medium text-cool-sky-200 hover:bg-cool-sky-900"
          >
            {isIncomplete ? "Finish onboarding" : "Edit business"}
          </Link>
          <button
            type="button"
            onClick={() => start.mutate()}
            disabled={start.isPending || isIncomplete}
            className="rounded-full bg-cool-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400 disabled:opacity-60"
          >
            {start.isPending ? "Starting…" : "Find creators"}
          </button>
        </div>
      </section>

      {status.data?.running ? (
        <p className="rounded-2xl bg-cool-sky-900 px-4 py-3 text-sm text-cool-sky-200">
          Discovery is running — scraping, summarising and ranking creators…
        </p>
      ) : null}

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-cool-sky-100">
            Matched creators
          </h3>
          <span className="text-sm text-cool-sky-300">
            {matches.data?.length ?? 0} matches
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {matches.data?.length ? (
            matches.data.map((match) => (
              <article
                key={match.id}
                className="glass-surface flex flex-col rounded-3xl p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-semibold text-cool-sky-100">
                      {match.creator.name}
                    </h4>
                    <p className="text-xs text-cool-sky-300">
                      {match.creator.handleIg ?? match.creator.handleTiktok ?? "no handle"}
                      {match.creator.city ? ` · ${match.creator.city}` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-royal-gold-800 px-2.5 py-1 text-xs font-bold text-royal-gold-200">
                    {Math.round(match.score * 100)}%
                  </span>
                </div>

                <p className="mt-3 text-sm text-cool-sky-200">{match.reason}</p>

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-cool-sky-300">
                  <span>
                    {match.creator.followerCount?.toLocaleString() ?? "—"} followers
                  </span>
                  <span>
                    {match.creator.avgViews?.toLocaleString() ?? "—"} avg views
                  </span>
                  <span>{match.creator.portfolioCount} portfolio items</span>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <span className="rounded-full bg-cool-sky-900 px-2.5 py-1 text-xs font-medium text-cool-sky-300">
                    {match.status}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateStatus.mutate({ id: match.id, status: "CONTACTED" })
                    }
                    className="rounded-full bg-cool-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cool-sky-400"
                  >
                    Mark contacted
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateStatus.mutate({ id: match.id, status: "DECLINED" })
                    }
                    className="rounded-full border border-rose-kiss-800 px-3 py-1.5 text-xs font-medium text-rose-kiss-400 hover:bg-rose-kiss-900"
                  >
                    Decline
                  </button>
                </div>
              </article>
            ))
          ) : (
            <p className="text-sm text-cool-sky-300">
              No matches yet. Finish onboarding and press “Find creators”.
            </p>
          )}
        </div>
      </section>

      <section className="glass-surface rounded-3xl p-6">
        <h3 className="text-lg font-semibold text-cool-sky-100">
          Ask for a better match
        </h3>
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
            className="w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400"
          />
          <button
            type="submit"
            className="rounded-xl bg-cool-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400"
          >
            Re-rank
          </button>
        </form>
      </section>
    </div>
  );
}
