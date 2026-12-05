"use client";

import { useEffect, useMemo, useState } from "react";

import { UgcVideoTile } from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";

export type PickerItem = {
  id: string;
  type: string;
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  description: string | null;
  tags: string[];
  views?: number | null;
  likes?: number | null;
  shares?: number | null;
  postedAt?: string | Date | null;
  createdAt?: string | Date | null;
};

export type PickerBusiness = {
  id: string;
  name: string;
  category?: string | null;
  city?: string | null;
  igHandle?: string | null;
};

function timeOf(item: PickerItem): number {
  const value = item.postedAt ?? item.createdAt;
  if (!value) return 0;
  const time = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isNaN(time) ? 0 : time;
}

function popularity(item: PickerItem): number {
  return (item.views ?? 0) + (item.likes ?? 0) * 2 + (item.shares ?? 0) * 3;
}

function words(text: string | null | undefined): string[] {
  return (text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3);
}

/** How strongly a video relates to a business (0 = no relation). */
export function businessMatchScore(
  item: PickerItem,
  business: PickerBusiness,
): number {
  const haystack = `${item.title ?? ""} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
  let score = 0;
  const fullName = business.name.trim().toLowerCase();
  if (fullName && haystack.includes(fullName)) score += 3;
  for (const token of [...words(business.name), ...words(business.igHandle)]) {
    if (haystack.includes(token)) score += 1;
  }
  return score;
}

/**
 * Recommended ids: business-matched videos first (strongest match wins), else
 * the most popular by views/likes/shares.
 */
export function recommendIds(
  items: PickerItem[],
  businessId: string | null | undefined,
  businesses: PickerBusiness[] | undefined,
  limit = 4,
): string[] {
  const videos = items.filter((item) => item.type === "VIDEO");
  const business = businesses?.find((candidate) => candidate.id === businessId);
  if (business) {
    const scored = videos
      .map((item) => ({ id: item.id, score: businessMatchScore(item, business) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
    if (scored.length) return scored.slice(0, limit).map((entry) => entry.id);
  }
  return [...videos]
    .sort((a, b) => popularity(b) - popularity(a))
    .slice(0, limit)
    .map((item) => item.id);
}

export function VideoPicker({
  items,
  handle,
  selectedIds,
  onChange,
  recommendedIds = [],
  businesses,
  businessId,
  onBusinessChange,
  maxSelect,
  searchPlaceholder = "Search your videos by title, caption or tag…",
}: {
  items: PickerItem[];
  handle?: string;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  recommendedIds?: string[];
  businesses?: PickerBusiness[];
  businessId?: string | null;
  onBusinessChange?: (id: string | null) => void;
  maxSelect?: number;
  searchPlaceholder?: string;
}) {
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(6);

  // A new search or business starts from the first page again.
  useEffect(() => setVisible(6), [search, businessId]);

  const videos = useMemo(
    () => items.filter((item) => item.type === "VIDEO"),
    [items],
  );
  const newestFirst = useMemo(
    () => [...videos].sort((a, b) => timeOf(b) - timeOf(a)),
    [videos],
  );
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return newestFirst;
    return newestFirst.filter((item) =>
      [item.title, item.description, item.tags.join(" "), item.url]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(query)),
    );
  }, [newestFirst, search]);

  const selected = new Set(selectedIds);
  const recommended = new Set(recommendedIds);

  function toggle(id: string) {
    if (selected.has(id)) {
      onChange(selectedIds.filter((value) => value !== id));
    } else if (!maxSelect || selectedIds.length < maxSelect) {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {businesses && onBusinessChange ? (
        <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-ink">
          What business is this for?
          <select
            className="w-full rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-medium text-ink shadow-brutal-sm outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40"
            value={businessId ?? ""}
            onChange={(event) =>
              onBusinessChange(event.target.value || null)
            }
          >
            <option value="">None — most popular videos</option>
            {businesses.map((business) => (
              <option key={business.id} value={business.id}>
                {business.name}
                {business.city ? ` · ${business.city}` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={searchPlaceholder}
          className="min-w-0 flex-1 rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-medium text-ink shadow-brutal-sm outline-none placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40"
        />
        <span className="text-xs font-bold text-cool-sky-300">
          {selectedIds.length} picked
          {maxSelect ? ` / ${maxSelect}` : ""} · {filtered.length} shown
        </span>
      </div>

      {recommendedIds.length ? (
        <p className="text-xs font-bold text-ink">
          <span className="mr-1.5 rounded bg-royal-gold-500 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
            Recommended
          </span>
          Pre-selected from {businessId ? "this business" : "your most popular"} — change anything.
        </p>
      ) : null}

      {filtered.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {filtered.slice(0, visible).map((item) => (
            <div key={item.id} className="relative">
              {recommended.has(item.id) ? (
                <span className="absolute -top-1.5 -left-1.5 z-10">
                  <Badge tone="gold" className="px-1.5 py-0.5 text-[10px]">
                    ★
                  </Badge>
                </span>
              ) : null}
              <UgcVideoTile
                video={{
                  key: item.id,
                  url: item.url,
                  thumbnail: item.thumbnailUrl,
                  handle,
                  caption: item.title ?? item.description,
                  views: item.views ?? undefined,
                  likes: item.likes ?? undefined,
                  shares: item.shares ?? undefined,
                }}
                selectable
                selected={selected.has(item.id)}
                onSelect={() => toggle(item.id)}
              />
            </div>
          ))}
          {filtered.length > visible ? (
            <button
              type="button"
              onClick={() => setVisible((count) => count + 12)}
              className="col-span-full rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-bold text-ink shadow-brutal-sm transition hover:bg-cool-sky-900 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
            >
              View more ({filtered.length - visible} left)
            </button>
          ) : null}
        </div>
      ) : (
        <p className="text-sm font-medium text-cool-sky-300">
          {videos.length
            ? "No videos match that search."
            : "No videos yet — import your TikTok videos first."}
        </p>
      )}
    </div>
  );
}
