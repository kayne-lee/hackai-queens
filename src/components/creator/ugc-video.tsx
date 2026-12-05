"use client";

import { useEffect, useState } from "react";

import { Badge } from "~/components/ui/badge";

/** A creator video about a business, normalized from evidence or portfolio items. */
export type UgcVideo = {
  key: string;
  url?: string;
  thumbnail?: string | null;
  handle?: string | null;
  caption?: string | null;
  views?: number;
  likes?: number;
  shares?: number;
  label?: string;
  sponsored?: boolean;
  onPlatform?: boolean;
};

/**
 * Embeddable player URL. We never store video files: TikTok and Instagram
 * both offer public embed players.
 */
export function embedUrl(url: string | undefined): string | null {
  if (!url) return null;
  const tiktok = /tiktok\.com\/@[^/]+\/video\/(\d+)/.exec(url)?.[1];
  if (tiktok) return `https://www.tiktok.com/player/v1/${tiktok}?description=1&music_info=1`;
  const ig = /instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)/.exec(url);
  if (ig) return `https://www.instagram.com/${ig[1]}/${ig[2]}/embed`;
  return null;
}

function compact(value: number | undefined): string | null {
  if (value == null) return null;
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

export function UgcVideoTile({
  video,
  onPlay,
  onSelect,
  selectable = false,
  selected = false,
  size = "md",
  variant = "brutal",
}: {
  video: UgcVideo;
  onPlay?: (video: UgcVideo) => void;
  onSelect?: (video: UgcVideo) => void;
  /** When true, clicking toggles selection instead of playing. */
  selectable?: boolean;
  selected?: boolean;
  size?: "sm" | "md";
  /** brutal = hard ink border + offset shadow; clean = soft UI card. */
  variant?: "brutal" | "clean";
}) {
  const views = compact(video.views);
  const likes = compact(video.likes);
  const shares = compact(video.shares);
  const activate = () => {
    if (selectable) onSelect?.(video);
    else onPlay?.(video);
  };
  return (
    <button
      type="button"
      onClick={activate}
      aria-pressed={selectable ? selected : undefined}
      className={
        variant === "clean"
          ? `group flex w-full flex-col gap-2 rounded-2xl border bg-white p-2 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              selected ? "border-ink ring-2 ring-ink" : "border-black/10"
            }`
          : `group flex w-full flex-col gap-2 rounded-chunky border-2 border-ink bg-bright-snow p-2 text-left shadow-brutal-sm transition hover:-translate-y-0.5 ${
              selected ? "ring-2 ring-ink ring-offset-2" : ""
            }`
      }
    >
      <div
        className={
          variant === "clean"
            ? "relative w-full overflow-hidden rounded-xl"
            : "relative w-full overflow-hidden rounded-lg"
        }
      >
        {video.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbnail}
            alt={video.caption ?? "Creator video"}
            loading="lazy"
            className="aspect-[9/16] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[9/16] w-full items-center justify-center bg-cool-sky-900 text-xs font-bold uppercase tracking-wide text-cool-sky-300">
            No preview
          </div>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-ink/0 text-sm font-black uppercase tracking-wide text-white opacity-0 transition group-hover:bg-ink/30 group-hover:opacity-100">
          {selectable ? (selected ? "Selected" : "+ Select") : "▶"}
        </span>
        {selectable && (
          <span
            className={`absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-ink text-xs font-black ${
              selected ? "bg-ink text-white" : "bg-white text-ink"
            }`}
          >
            {selected ? "✓" : ""}
          </span>
        )}
        {(views !== null || likes !== null || shares !== null) && (
          <span className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
            {views && (
              <span className="rounded-md bg-ink/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
                ▶ {views}
              </span>
            )}
            {likes && (
              <span className="rounded-md bg-ink/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
                ♥ {likes}
              </span>
            )}
            {shares && (
              <span className="rounded-md bg-ink/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
                ↗ {shares}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 px-0.5">
        {video.handle && <span className="text-xs font-black text-ink">@{video.handle.replace(/^@/, "")}</span>}
        {size === "md" && (
          <div className="flex flex-wrap gap-1">
            {video.onPlatform && <Badge tone="gold" className="px-1.5 py-0.5 text-[10px]">On platform</Badge>}
            {video.sponsored && <Badge tone="rose" className="px-1.5 py-0.5 text-[10px]">Sponsored</Badge>}
            {video.label && <Badge tone="snow" className="px-1.5 py-0.5 text-[10px]">{video.label}</Badge>}
          </div>
        )}
        {size === "md" && video.caption && (
          <p className="line-clamp-2 text-xs text-cool-sky-200">{video.caption}</p>
        )}
      </div>
    </button>
  );
}

/** Modal with the platform's embedded player (falls back to a link). */
export function VideoModal({ video, onClose }: { video: UgcVideo | null; onClose: () => void }) {
  useEffect(() => {
    if (!video) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [video, onClose]);

  if (!video) return null;
  const src = embedUrl(video.url);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Creator video"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-sm flex-col gap-3 rounded-chunky border-2 border-ink bg-bright-snow p-3 shadow-brutal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-black text-ink">
            {video.handle ? `@${video.handle.replace(/^@/, "")}` : "Creator video"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-bold text-ink"
          >
            Close
          </button>
        </div>
        {src ? (
          <iframe
            src={src}
            title="Creator video"
            className="aspect-[9/16] max-h-[75vh] w-full rounded-lg border-2 border-ink bg-ink"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : null}
        {video.url && (
          <a href={video.url} target="_blank" rel="noreferrer" className="text-center text-xs font-bold text-ink underline">
            Open on {video.url.includes("instagram") ? "Instagram" : "TikTok"}
          </a>
        )}
      </div>
    </div>
  );
}

/** Small hook for a grid of tiles sharing one modal. */
export function useVideoModal() {
  const [playing, setPlaying] = useState<UgcVideo | null>(null);
  return { playing, play: setPlaying, close: () => setPlaying(null) };
}
