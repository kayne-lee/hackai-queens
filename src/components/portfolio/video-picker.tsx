"use client";

import { useEffect, useMemo, useState } from "react";

import { UgcVideoTile } from "~/components/creator/ugc-video";
import { Badge } from "~/components/ui/badge";
import {
  sortNewestFirst,
  type RecommendBusiness,
  type RecommendItem,
} from "~/lib/portfolio-recommend";

export type PickerItem = RecommendItem;
export type PickerBusiness = RecommendBusiness;
export { businessMatchScore, recommendIds } from "~/lib/portfolio-recommend";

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
  const newestFirst = useMemo(() => sortNewestFirst(videos), [videos]);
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
        <label className="text-ink flex flex-col gap-1 text-xs font-black tracking-wide uppercase">
          What business is this for?
          <select
            className="border-ink text-ink shadow-brutal-sm focus:border-cool-sky-400 focus:ring-cool-sky-400/40 w-full rounded-xl border-2 bg-white px-3 py-2 text-sm font-medium outline-none focus:ring-2"
            value={businessId ?? ""}
            onChange={(event) => onBusinessChange(event.target.value || null)}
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
          className="border-ink text-ink shadow-brutal-sm placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-cool-sky-400/40 min-w-0 flex-1 rounded-xl border-2 bg-white px-3 py-2 text-sm font-medium outline-none focus:ring-2"
        />
        <span className="text-cool-sky-300 text-xs font-bold">
          {selectedIds.length} picked
          {maxSelect ? ` / ${maxSelect}` : ""} · {filtered.length} shown
        </span>
      </div>

      {recommendedIds.length ? (
        <p className="text-ink text-xs font-bold">
          <span className="bg-royal-gold-500 mr-1.5 rounded px-1.5 py-0.5 text-[10px] tracking-wide uppercase">
            Recommended
          </span>
          Pre-selected from {businessId ? "this business" : "your most popular"}{" "}
          — change anything.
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
              className="border-ink text-ink shadow-brutal-sm hover:bg-cool-sky-900 col-span-full rounded-xl border-2 bg-white px-3 py-2 text-sm font-bold transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
            >
              View more ({filtered.length - visible} left)
            </button>
          ) : null}
        </div>
      ) : (
        <p className="text-cool-sky-300 text-sm font-medium">
          {videos.length
            ? "No videos match that search."
            : "No videos yet — import your TikTok videos first."}
        </p>
      )}
    </div>
  );
}
