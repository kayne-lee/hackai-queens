"use client";

import Link from "next/link";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  UgcVideoTile,
  VideoModal,
  useVideoModal,
  type UgcVideo,
} from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import type { UgcEvidence } from "~/lib/json";
import { isPitchStatus, STATUS_LABEL } from "~/lib/pitch";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { SkeletonList } from "~/components/ui/loaders";

const KIND_LABEL: Record<string, string> = {
  COAUTHOR: "Collab post",
  TAGGED_POST: "Tagged them",
  BUSINESS_TAG: "Featured",
  TIKTOK_MENTION: "TikTok",
};

type PlatformVideo = {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  creatorName: string;
  creatorHandle: string | null;
};

/** On-platform creators' videos first, then discovered creator videos. */
export function businessVideos(business: {
  platformVideos: PlatformVideo[];
  evidence: UgcEvidence[];
}): UgcVideo[] {
  const platform: UgcVideo[] = business.platformVideos.map((video) => ({
    key: `p-${video.id}`,
    url: video.url,
    thumbnail: video.thumbnailUrl,
    handle: video.creatorHandle ?? video.creatorName,
    caption: video.title,
    onPlatform: true,
  }));
  const seen = new Set(platform.map((video) => video.url));
  // One post can appear once per creator (e.g. an IG collab with two
  // co-authors): show it once and credit every creator on it.
  const discovered = new Map<string, UgcVideo>();
  const handles = new Map<string, string[]>();
  for (const item of business.evidence) {
    if (!item.url || seen.has(item.url)) continue;
    const existing = discovered.get(item.url);
    if (existing) {
      const credited = handles.get(item.url) ?? [];
      const handle = item.creatorHandle.replace(/^@/, "");
      if (handle && !credited.includes(handle)) {
        credited.push(handle);
        handles.set(item.url, credited);
        // Rendered as "@a + @b" (the tile adds the first "@").
        existing.handle = credited.join(" + @");
      }
      existing.sponsored = existing.sponsored || item.sponsored;
      existing.thumbnail = existing.thumbnail ?? item.thumbnail;
      continue;
    }
    handles.set(item.url, [item.creatorHandle.replace(/^@/, "")]);
    discovered.set(item.url, {
      key: `e-${item.url}`,
      url: item.url,
      thumbnail: item.thumbnail,
      handle: item.creatorHandle,
      caption: item.caption,
      views: item.views,
      sponsored: item.sponsored,
      label: KIND_LABEL[item.kind] ?? item.kind,
    });
  }
  return [...platform, ...discovered.values()];
}

const CATEGORY_LABEL: Record<string, string> = {
  cafe: "Café",
  dessert: "Dessert",
  food: "Restaurant",
};

function placeLine(category: string | null, address: string | null): string {
  const label = category
    ? (CATEGORY_LABEL[category] ?? category)
    : "Local spot";
  return address ? `${label} on ${address}` : label;
}

export function statusBadge(status: string, platformVideos: number) {
  if (status === "CONFIRMED")
    return { tone: "rose" as const, label: "Works with creators" };
  if (status === "LIKELY")
    return { tone: "sky" as const, label: "Creators post here" };
  if (platformVideos > 0)
    return { tone: "gold" as const, label: "Platform creator video" };
  if (status === "NONE_FOUND")
    return { tone: "snow" as const, label: "No creator videos yet" };
  if (status === "ERROR")
    return { tone: "snow" as const, label: "Couldn't check yet" };
  return { tone: "snow" as const, label: "Not checked yet" };
}

function compact(value: number | null | undefined): string | null {
  if (value == null) return null;
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

/** Copies a prepared intro message; the label confirms what happened. */
function CopyIntroButton({ message }: { message: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <BrutalButton
      size="sm"
      variant="accent"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(message);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied!" : "Copy Intro Message"}
    </BrutalButton>
  );
}

const CATEGORY_FILTERS: Array<{ id: LocalCategory | null; label: string }> = [
  { id: null, label: "All" },
  { id: "food", label: "Restaurants" },
  { id: "cafe", label: "Cafés" },
  { id: "dessert", label: "Desserts" },
];

type LocalCategory = "cafe" | "dessert" | "food";

const PAGE_SIZE = 40;

const controlClass =
  "h-11 rounded-chunky border-2 border-ink bg-white px-3 text-sm font-bold text-ink shadow-brutal-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-kiss-500";

/** Mirror the picked city into the URL so a reload / shared link keeps it. */
function setUrlParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  window.history.replaceState(null, "", url);
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/**
 * "Brands to pitch": local businesses in a city that creators already make
 * videos for. Creators can pick another
 * supported city, search every food spot we know there, and filter by type.
 */
export function LocalBrands({ embedded = false }: { embedded?: boolean } = {}) {
  const utils = api.useUtils();
  const { playing, play, close } = useVideoModal();
  const [cityKey, setCityKey] = useState<string | undefined>(() =>
    typeof window === "undefined"
      ? undefined
      : (new URL(window.location.href).searchParams.get("city") ?? undefined),
  );
  const [searchText, setSearchText] = useState("");
  const [category, setCategory] = useState<LocalCategory | null>(null);
  const search = useDebounced(searchText.trim(), 250);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // A new search / filter / city starts from the first page again.
  useEffect(() => setLimit(PAGE_SIZE), [search, category, cityKey]);

  const pitchStatuses = api.pitch.statuses.useQuery();
  const query = api.creator.localBusinesses.useQuery(
    {
      cityKey,
      search: search || undefined,
      category: category ?? undefined,
      take: limit,
    },
    {
      placeholderData: keepPreviousData,
      // Keep polling while a discovery job is running.
      refetchInterval: (q) => {
        const status = q.state.data?.discovery?.status;
        return status === "PENDING" || status === "RUNNING" ? 5000 : false;
      },
    },
  );
  const refresh = api.creator.refreshLocalBusinesses.useMutation({
    onSuccess: () => void utils.creator.localBusinesses.invalidate(),
  });
  const saveCity = api.creator.updateProfile.useMutation({
    onSuccess: async () => {
      setCityKey(undefined);
      setUrlParam("city", null);
      await Promise.all([
        utils.creator.localBusinesses.invalidate(),
        utils.creator.getProfile.invalidate(),
      ]);
    },
  });

  const pickCity = (key: string) => {
    const next = key || undefined;
    setCityKey(next);
    setUrlParam("city", next ?? null);
  };

  const data = query.data;
  if (query.isLoading) {
    return (
      <SkeletonList
        label="Finding brands near you"
        className="md:grid-cols-2"
      />
    );
  }
  if (!data) {
    return (
      <p className="text-ink text-sm font-bold">
        We couldn&apos;t load local brands. Try refreshing.
      </p>
    );
  }

  const cityPicker = (
    <label className="text-ink flex min-w-0 flex-col gap-1.5 text-xs font-black tracking-wide uppercase">
      Location
      <select
        aria-label="Pick a city"
        value={data.city?.key ?? ""}
        onChange={(event) => pickCity(event.target.value)}
        className={cn(controlClass, "pr-8")}
      >
        {!data.city && <option value="">Pick a city…</option>}
        {data.cities.map((city) => (
          <option key={city.key} value={city.key}>
            {city.name}, {city.region}
            {city.key === data.homeCityKey ? " (your city)" : ""}
          </option>
        ))}
        <option disabled>More cities coming soon</option>
      </select>
    </label>
  );

  if (!data.supported || !data.city) {
    return (
      <Card className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-ink text-2xl font-black">Brands to pitch</h2>
          <p className="text-cool-sky-200 mt-2 max-w-prose text-sm">
            Pick a city to see local cafés and restaurants that already work
            with creators. We cover{" "}
            {data.cities.map((city) => city.name).join(" and ")} so far.
          </p>
        </div>
        <div className="max-w-xs">{cityPicker}</div>
        <BrutalButton
          href="/creator/profile"
          size="sm"
          variant="ghost"
          className="w-fit"
        >
          Set Your City on Your Profile
        </BrutalButton>
      </Card>
    );
  }

  const city = data.city;
  const viewingOther = city.key !== data.homeCityKey;
  const searching = data.searching;
  const running =
    data.discovery?.status === "PENDING" ||
    data.discovery?.status === "RUNNING";
  const { recommendations, stats } = data;

  return (
    <section
      aria-labelledby={embedded ? undefined : "brands-heading"}
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!embedded && (
            <h2 id="brands-heading" className="text-ink text-2xl font-black">
              Brands to pitch in {city.name}
            </h2>
          )}
          <p className="text-cool-sky-200 mt-1 max-w-prose text-sm">
            Local spots creators already make videos for, so you know
            they&apos;re open to working with you.
          </p>
        </div>
        {running ? (
          <Badge tone="gold">Scanning {city.name}</Badge>
        ) : !searching && recommendations.length === 0 ? (
          <BrutalButton
            size="sm"
            variant="primary"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate({ cityKey: city.key })}
          >
            Scan {city.name}
          </BrutalButton>
        ) : null}
      </div>

      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          {cityPicker}
          <label className="text-ink flex min-w-0 flex-col gap-1.5 text-xs font-black tracking-wide uppercase">
            Search
            <input
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder={`Search ${city.name} restaurants, cafés, streets…`}
              className={cn(
                controlClass,
                "placeholder:text-ink/40 w-full font-medium",
              )}
            />
          </label>
        </div>
        <div
          role="group"
          aria-label="Filter by type"
          className="flex flex-wrap items-center gap-2"
        >
          {CATEGORY_FILTERS.map((filter) => {
            const selected = category === filter.id;
            const count =
              filter.id && data.categoryCounts
                ? data.categoryCounts[filter.id]
                : null;
            return (
              <button
                key={filter.label}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(filter.id)}
                className={cn(
                  "border-ink text-ink focus-visible:outline-rose-kiss-500 rounded-full border-2 px-3 py-1 text-sm font-black transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                  selected
                    ? "bg-royal-gold-500 shadow-brutal-sm"
                    : "bg-bright-snow hover:bg-cool-sky-900",
                )}
              >
                {filter.label}
                {count != null ? (
                  <span className="text-ink/60 ml-1 tabular-nums">{count}</span>
                ) : null}
              </button>
            );
          })}
          {(searching || viewingOther) && (
            <button
              type="button"
              onClick={() => {
                setSearchText("");
                setCategory(null);
                if (viewingOther && data.homeCityKey)
                  pickCity(data.homeCityKey);
              }}
              className="text-ink text-sm font-bold underline underline-offset-2"
            >
              Clear
            </button>
          )}
        </div>
        {viewingOther && (
          <div className="text-ink flex flex-wrap items-center gap-3 text-sm">
            <span className="font-bold">
              You&apos;re browsing {city.name}
              {data.homeCityKey ? ", not your profile city." : "."}
            </span>
            <BrutalButton
              busy={saveCity.isPending}
              size="sm"
              variant="ghost"
              disabled={saveCity.isPending}
              onClick={() =>
                saveCity.mutate({ city: `${city.name}, ${city.region}` })
              }
            >
              {saveCity.isPending ? "Saving" : `Make ${city.name} My City`}
            </BrutalButton>
          </div>
        )}
      </Card>

      {searching && (
        <p className="text-ink text-sm font-bold" aria-live="polite">
          {data.stats?.matches ?? 0}{" "}
          {data.stats?.matches === 1 ? "spot" : "spots"}
          {search ? ` matching “${search}”` : ""}
          {data.stats && data.stats.matches > recommendations.length
            ? ` (showing ${recommendations.length})`
            : ""}
          . Spots with creator videos come first.
        </p>
      )}

      {recommendations.length === 0 ? (
        <Card className="p-6">
          <p className="text-ink text-sm font-bold">
            {searching
              ? `No ${city.name} spots match that. Try another name or street, or clear the filters.`
              : running
                ? "We're finding local businesses and checking which creators post about them. This takes a few minutes."
                : `We haven't found ${city.name} brands with creator videos yet. Start a scan to look.`}
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {recommendations.map((business) => {
            const followers = compact(business.igFollowers);
            const videos = businessVideos(business);
            const badge = statusBadge(
              business.ugcStatus,
              business.platformVideos.length,
            );
            const href = `/creator/local-brands/${business.id}`;
            const rawPitch = pitchStatuses.data?.[business.id];
            const pitchStatus =
              rawPitch && isPitchStatus(rawPitch) ? rawPitch : null;
            return (
              <li key={business.id}>
                <Card className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={href}
                        className="text-ink text-xl font-black hover:underline"
                      >
                        {business.name}
                      </Link>
                      <p className="text-cool-sky-200 text-sm">
                        {placeLine(business.category, business.address)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {pitchStatus && (
                        <Badge tone="ink">
                          Pitch: {STATUS_LABEL[pitchStatus]}
                        </Badge>
                      )}
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {business.nicheFit && (
                        <Badge tone="snow">Fits your niche</Badge>
                      )}
                    </div>
                  </div>

                  {business.mutuals.length > 0 && (
                    <p className="text-ink text-sm font-bold">
                      Your mutual{" "}
                      {business.mutuals.map((m) => `@${m}`).join(", ")} made a
                      video for them.
                    </p>
                  )}

                  {videos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {videos.slice(0, 4).map((video, index) => (
                        <div
                          key={video.key}
                          className={
                            index === 3 ? "hidden sm:block" : undefined
                          }
                        >
                          <UgcVideoTile video={video} onPlay={play} size="sm" />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {business.introMessage && (
                      <CopyIntroButton message={business.introMessage} />
                    )}
                    <BrutalButton
                      href={`${href}#pitch`}
                      size="sm"
                      variant={business.introMessage ? "ghost" : "primary"}
                    >
                      {pitchStatus
                        ? pitchStatus === "DRAFT"
                          ? "Finish Your Pitch"
                          : "View Your Pitch"
                        : business.introMessage
                          ? "Pitch Them Directly"
                          : "Pitch Them"}
                    </BrutalButton>
                    {videos.length > 4 && (
                      <BrutalButton href={href} size="sm" variant="ghost">
                        See All {videos.length} Videos
                      </BrutalButton>
                    )}
                    {business.igHandle && (
                      <BrutalButton
                        href={`https://www.instagram.com/${business.igHandle}/`}
                        size="sm"
                        variant="ghost"
                      >
                        @{business.igHandle}
                        {followers ? ` (${followers})` : ""}
                      </BrutalButton>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {searching && stats && stats.matches > recommendations.length && (
        <BrutalButton
          busy={query.isFetching}
          size="sm"
          variant="ghost"
          className="w-fit self-center"
          disabled={query.isFetching}
          onClick={() => setLimit((value) => value + PAGE_SIZE)}
        >
          {query.isFetching
            ? "Loading"
            : `Show More (${stats.matches - recommendations.length} left)`}
        </BrutalButton>
      )}

      {stats && (
        <p className="text-cool-sky-300 text-xs">
          {stats.checked} of {stats.total} {city.name} food spots checked so
          far.
          {data.cityInferred
            ? ` We placed you in ${data.city.name} from your video hashtags.`
            : ""}
        </p>
      )}

      <VideoModal video={playing} onClose={close} />
    </section>
  );
}
