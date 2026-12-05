"use client";

import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const JOB_LABELS: Record<string, string> = {
  SCRAPE_INSTAGRAM: "Instagram scan",
  SCRAPE_TIKTOK: "TikTok scan",
  SCRAPE_WEBSITE: "Website scan",
  PARSE_FILE: "File reading",
  SUMMARIZE_BUSINESS: "Business summary",
  GENERATE_MATCHES: "Creator matching",
};

const STEP_DOTS: Record<string, string> = {
  tool: "bg-cool-sky-500",
  text: "bg-sky-300",
  info: "bg-bright-snow",
  result: "bg-royal-gold-500",
};

type ProgressStepView = {
  at: number;
  label: string;
  kind?: "tool" | "text" | "info" | "result";
};

type DiscoveryJobView = {
  id: string;
  type: string;
  status: string;
  error: string | null;
  progress: { steps: ProgressStepView[]; updatedAt?: number };
};

/** Live timeline of what the discovery agent is doing right now. */
function DiscoveryProgress({ jobs }: { jobs: DiscoveryJobView[] }) {
  const active = jobs.filter(
    (job) => job.status === "PENDING" || job.status === "RUNNING",
  );
  const visible = active.length ? active : jobs.slice(0, 1);

  return (
    <GlassCard brutal className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-ink text-lg font-black">Discovery progress</h3>
          <p className="text-cool-sky-300 text-sm">
            Live view of what the agent is doing. Steps appear as it works.
          </p>
        </div>
        <Badge tone="gold">Running</Badge>
      </div>

      <div className="mt-5 flex flex-col gap-5">
        {visible.length ? (
          visible.map((job) => <JobProgressTimeline key={job.id} job={job} />)
        ) : (
          <p className="text-cool-sky-300 text-sm">
            Waiting for the worker to pick up the first job…
          </p>
        )}
      </div>
    </GlassCard>
  );
}

function JobProgressTimeline({ job }: { job: DiscoveryJobView }) {
  const steps = job.progress?.steps ?? [];
  const visibleSteps = steps.slice(-8);
  const hidden = steps.length - visibleSteps.length;
  const isRunning = job.status === "RUNNING";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink text-sm font-black">
          {JOB_LABELS[job.type] ?? job.type}
        </span>
        <Badge tone={isRunning ? "sky" : "glass"}>
          {job.status.toLowerCase()}
        </Badge>
        {steps.length ? (
          <span className="text-cool-sky-300 text-xs font-medium">
            {steps.length} step{steps.length === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      {steps.length === 0 ? (
        <p className="text-cool-sky-300 mt-2 flex items-center gap-2 text-sm">
          <span className="bg-cool-sky-500 inline-block h-2 w-2 animate-pulse rounded-full" />
          Waiting for first step…
        </p>
      ) : (
        <ol className="mt-3 flex flex-col gap-2">
          {hidden > 0 ? (
            <li className="text-cool-sky-300 pl-1 text-xs font-medium">
              +{hidden} earlier step{hidden === 1 ? "" : "s"}
            </li>
          ) : null}
          {visibleSteps.map((step, index) => {
            const isLatest = index === visibleSteps.length - 1;
            return (
              <li
                key={`${step.at}-${index}-${step.label}`}
                className={cn(
                  "flex items-start gap-3 rounded-lg border-2 px-3 py-2 text-sm",
                  isLatest
                    ? "border-ink bg-royal-gold-900 text-ink shadow-brutal-sm font-semibold"
                    : "text-cool-sky-300 border-transparent",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "border-ink mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2",
                    isLatest
                      ? "bg-rose-kiss-500"
                      : (STEP_DOTS[step.kind ?? "info"] ?? "bg-bright-snow"),
                  )}
                />
                <span className="min-w-0 break-words">{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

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
          <h2 className="text-ink text-xl font-black">
            {profile.data?.name ?? "Your business"}
          </h2>
          <p className="text-cool-sky-200 text-sm">
            {profile.data?.category ?? "Add your category"}
            {profile.data?.city ? ` · ${profile.data.city}` : ""}
            {profile.data?.budgetMax
              ? ` · up to $${profile.data.budgetMax}/post`
              : ""}
          </p>
          {profile.data?.summary?.summary ? (
            <p className="text-cool-sky-300 mt-2 max-w-2xl text-sm">
              {profile.data.summary.summary}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <BrutalButton href="/business/onboarding" variant="ghost" size="sm">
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
        <DiscoveryProgress jobs={status.data.jobs} />
      ) : null}

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-ink text-lg font-black">Matched creators</h3>
          <span className="text-cool-sky-300 text-sm font-medium">
            {matches.data?.length ?? 0} matches
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {matches.data?.length ? (
            matches.data.map((match) => (
              <GlassCard key={match.id} brutal className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-ink text-base font-bold">
                      {match.creator.name}
                    </h4>
                    <p className="text-cool-sky-300 text-xs">
                      {match.creator.handleIg ??
                        match.creator.handleTiktok ??
                        "no handle"}
                      {match.creator.city ? ` · ${match.creator.city}` : ""}
                    </p>
                  </div>
                  <Badge tone="gold">{Math.round(match.score * 100)}%</Badge>
                </div>

                <p className="text-cool-sky-200 mt-3 flex-1 text-sm">
                  {match.reason}
                </p>

                <div className="text-cool-sky-300 mt-3 flex flex-wrap gap-3 text-xs font-medium">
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
            <p className="text-cool-sky-300 text-sm">
              No matches yet. Finish onboarding and press “Find creators”.
            </p>
          )}
        </div>
      </section>

      <GlassCard brutal className="p-6">
        <h3 className="text-ink text-lg font-black">Ask for a better match</h3>
        <p className="text-cool-sky-200 mt-1 text-sm">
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
            className="border-ink text-ink shadow-brutal-sm placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-cool-sky-400/40 w-full rounded-xl border-2 bg-white px-3 py-2 text-sm font-medium transition outline-none focus:ring-2"
          />
          <BrutalButton type="submit" variant="primary" className="shrink-0">
            Re-rank
          </BrutalButton>
        </form>
      </GlassCard>
    </div>
  );
}
