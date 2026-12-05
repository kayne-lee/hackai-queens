"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { LocalBrands } from "~/components/creator/local-brands";
import { PlatformBrandsFeed } from "~/components/creator/platform-brands-feed";
import { WarmIntrosFeed } from "~/components/creator/warm-intros-feed";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

type Path = "intros" | "local" | "platform";

const PATHS: Array<{ id: Path; label: string; desc: string }> = [
  { id: "intros", label: "Warm intros", desc: "A mutual already worked with them" },
  { id: "local", label: "Local brands", desc: "Spots creators already post about" },
  { id: "platform", label: "On Creator Circle", desc: "Brands here looking for creators" },
];

function isPath(value: string | null): value is Path {
  return value === "intros" || value === "local" || value === "platform";
}

/**
 * The three ways a creator lands a brand, side by side. Each tab shows how
 * many brands it has; with no `?path=` in the URL we open the first path that
 * has something in it, in the order a warm path beats a cold one.
 */
export function Opportunities({ initialPath }: { initialPath?: string | null }) {
  const intros = api.connection.suggestions.useQuery();
  const local = api.creator.localBusinesses.useQuery();
  const platform = api.creator.platformBrands.useQuery();

  const introCount = intros.data?.length;
  const localCount = local.data?.recommendations.length;
  const platformCount = platform.data?.length;
  const counts: Record<Path, number | undefined> = useMemo(
    () => ({ intros: introCount, local: localCount, platform: platformCount }),
    [introCount, localCount, platformCount],
  );

  const [path, setPath] = useState<Path | null>(() => {
    const value = initialPath ?? null;
    return isPath(value) ? value : null;
  });

  // Pick a sensible default once the counts are in.
  const loaded = !intros.isLoading && !local.isLoading && !platform.isLoading;
  useEffect(() => {
    if (path || !loaded) return;
    setPath(PATHS.find((item) => (counts[item.id] ?? 0) > 0)?.id ?? "local");
  }, [path, loaded, counts]);

  const select = (next: Path) => {
    setPath(next);
    const url = new URL(window.location.href);
    url.searchParams.set("path", next);
    window.history.replaceState(null, "", url);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = PATHS[(index + (event.key === "ArrowRight" ? 1 : PATHS.length - 1)) % PATHS.length];
    if (!next) return;
    select(next.id);
    document.getElementById(`path-tab-${next.id}`)?.focus();
  };

  const active = path ?? "intros";

  return (
    <section aria-labelledby="opportunities-heading" className="flex min-w-0 flex-col gap-5">
      <h2 id="opportunities-heading" className="text-2xl font-black text-ink">
        Ways to land your next brand
      </h2>

      <div role="tablist" aria-label="Ways to land a brand" className="grid grid-cols-3 gap-2 sm:gap-3">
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
                "flex flex-col rounded-chunky border-2 border-ink p-3 text-left sm:p-4 shadow-brutal transition-[transform,box-shadow,background-color] duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-kiss-500 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
                selected ? "bg-cool-sky-500" : "bg-white/80 hover:bg-cool-sky-900",
              )}
            >
              <span className="flex flex-col-reverse gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                <span className="text-sm font-black leading-tight text-ink sm:text-lg">{item.label}</span>
                <span className="text-2xl font-black tabular-nums text-ink">{count ?? "–"}</span>
              </span>
              <span className="mt-1 hidden text-sm font-medium text-ink/70 sm:block">{item.desc}</span>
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
          <p className="text-sm font-bold text-cool-sky-300">Finding brands for you…</p>
        ) : active === "intros" ? (
          <WarmIntrosFeed />
        ) : active === "local" ? (
          <LocalBrands embedded />
        ) : (
          <PlatformBrandsFeed />
        )}
      </div>
    </section>
  );
}
