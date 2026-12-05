"use client";

import { useEffect, useMemo, useState } from "react";

import { LocalBrands } from "~/components/creator/local-brands";
import { PitchesFeed } from "~/components/creator/pitches-feed";
import { TabStrip } from "~/components/creator/tab-strip";
import { WarmIntrosFeed } from "~/components/creator/warm-intros-feed";
import { WarmIntrosFeedSkeleton } from "~/components/creator/intro-skeletons";
import { MarkSpinner } from "~/components/ui/loaders";
import { api } from "~/trpc/react";

type Path = "intros" | "local" | "pitches";

const PATHS: Array<{ id: Path; label: string; desc: string }> = [
  {
    id: "intros",
    label: "Warm Intros",
    desc: "A mutual worked with them",
  },
  {
    id: "local",
    label: "Local Brands",
    desc: "Creators already post here",
  },
  {
    id: "pitches",
    label: "Your Pitches",
    desc: "Sent and drafted",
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

  const active = path ?? "intros";

  return (
    <section
      aria-labelledby="opportunities-heading"
      className="flex min-w-0 flex-col gap-5"
    >
      <h2 id="opportunities-heading" className="text-ink text-2xl font-black">
        Brands to Pitch
      </h2>

      <TabStrip
        idPrefix="path"
        label="Brands to pitch"
        active={active}
        onSelect={select}
        items={PATHS.map((item) => ({
          id: item.id,
          label: item.label,
          meta: counts[item.id] ?? (
            <MarkSpinner size={22} label={`Counting ${item.label}`} />
          ),
          desc:
            item.id === "pitches" && needsAction > 0
              ? `${needsAction} need${needsAction === 1 ? "s" : ""} a follow-up`
              : item.desc,
        }))}
      />

      <div
        id={`path-panel-${active}`}
        role="tabpanel"
        aria-labelledby={`path-tab-${active}`}
        className="min-w-0"
      >
        {!path ? (
          // Same stacked skeleton the intros feed shows, so the loader
          // doesn't switch from a 2-up grid to a vertical list.
          <WarmIntrosFeedSkeleton />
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
