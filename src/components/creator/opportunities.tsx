"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { LocalBrands } from "~/components/creator/local-brands";
import { PitchesFeed } from "~/components/creator/pitches-feed";
import { WarmIntrosFeed } from "~/components/creator/warm-intros-feed";
import { MarkSpinner, SkeletonList } from "~/components/ui/loaders";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

type Path = "intros" | "local" | "pitches";

const PATHS: Array<{ id: Path; label: string; desc: string }> = [
  {
    id: "intros",
    label: "Warm intros",
    desc: "A mutual already worked with them",
  },
  {
    id: "local",
    label: "Local brands",
    desc: "Spots creators already post about",
  },
  {
    id: "pitches",
    label: "Your pitches",
    desc: "Cold pitches you've sent and follow-ups",
  },
];

function isPath(value: string | null): value is Path {
  return value === "intros" || value === "local" || value === "pitches";
}

/**
 * The ways a creator lands a brand, side by side. Each tab shows how
 * many brands it has; with no `?path=` in the URL we open the first path that
 * has something in it, in the order a warm path beats a cold one.
 */
export function Opportunities({
  initialPath,
}: {
  initialPath?: string | null;
}) {
  const intros = api.connection.suggestions.useQuery();
  const local = api.creator.localBusinesses.useQuery();
  const pitches = api.pitch.list.useQuery();

  const introCount = intros.data?.length;
  const localCount = local.data?.recommendations.length;
  const pitchCount = pitches.data?.pitches.length;
  const needsAction = pitches.data?.needsAction ?? 0;
  const counts: Record<Path, number | undefined> = useMemo(
    () => ({ intros: introCount, local: localCount, pitches: pitchCount }),
    [introCount, localCount, pitchCount],
  );

  const [path, setPath] = useState<Path | null>(() => {
    const value = initialPath ?? null;
    return isPath(value) ? value : null;
  });

  // Pick a sensible default once the counts are in.
  const loaded = !intros.isLoading && !local.isLoading && !pitches.isLoading;
  useEffect(() => {
    if (path || !loaded) return;
    if (needsAction > 0) return setPath("pitches");
    setPath(
      PATHS.find((item) => item.id !== "pitches" && (counts[item.id] ?? 0) > 0)?.id ?? "local",
    );
  }, [path, loaded, counts, needsAction]);

  const select = (next: Path) => {
    setPath(next);
    const url = new URL(window.location.href);
    url.searchParams.set("path", next);
    window.history.replaceState(null, "", url);
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next =
      PATHS[
        (index + (event.key === "ArrowRight" ? 1 : PATHS.length - 1)) %
          PATHS.length
      ];
    if (!next) return;
    select(next.id);
    document.getElementById(`path-tab-${next.id}`)?.focus();
  };

  const active = path ?? "intros";

  return (
    <section
      aria-labelledby="opportunities-heading"
      className="flex min-w-0 flex-col gap-5"
    >
      <h2 id="opportunities-heading" className="text-ink text-2xl font-black">
        Ways to land your next brand
      </h2>

      <div
        role="tablist"
        aria-label="Ways to land a brand"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {PATHS.map((item, index) => {
          const selected = active === item.id;
          const count = counts[item.id];
          return (
            <button
              key={item.id}
              id={`path-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`path-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(item.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "rounded-chunky border-ink shadow-brutal focus-visible:outline-rose-kiss-500 flex flex-col border-2 p-3 text-left transition-[transform,box-shadow,background-color] duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none sm:p-4",
                selected
                  ? "bg-cool-sky-500"
                  : "bg-bright-snow hover:bg-cool-sky-900",
              )}
            >
              <span className="flex flex-col-reverse gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <span className="text-ink text-sm leading-tight font-black sm:text-lg">
                  {item.label}
                </span>
                <span className="text-ink text-2xl font-black tabular-nums">
                  {count ?? (
                    <MarkSpinner size={22} label={`Counting ${item.label}`} />
                  )}
                </span>
              </span>
              <span className="text-ink/70 mt-1 hidden text-sm font-medium sm:block">
                {item.id === "pitches" && needsAction > 0
                  ? `${needsAction} need${needsAction === 1 ? "s" : ""} your attention`
                  : item.desc}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`path-panel-${active}`}
        role="tabpanel"
        aria-labelledby={`path-tab-${active}`}
        className="min-w-0"
      >
        {!path ? (
          <SkeletonList
            count={2}
            label="Finding brands for you"
            className="md:grid-cols-2"
          />
        ) : active === "intros" ? (
          <WarmIntrosFeed />
        ) : active === "pitches" ? (
          <PitchesFeed onBrowse={() => select("local")} />
        ) : (
          <LocalBrands embedded />
        )}
      </div>
    </section>
  );
}
