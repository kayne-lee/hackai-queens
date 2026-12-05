"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";

/** A creator video about a business, normalized from evidence or portfolio items. */
export type UgcVideo = {
  key: string;
  url?: string;
  thumbnail?: string | null;
  handle?: string | null;
  /** Display name, shown as the title with the @handle under it. */
  name?: string | null;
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
  type Stat = { key: string; icon: ReactNode; value: string; label: string };
  const stats: Stat[] = [];
  if (views) stats.push({ key: "views", icon: <EyeIcon />, value: views, label: `${views} views` });
  if (likes) stats.push({ key: "likes", icon: <HeartIcon />, value: likes, label: `${likes} likes` });
  if (shares) stats.push({ key: "shares", icon: <ShareIcon />, value: shares, label: `${shares} shares` });
  // One badge per tile: sponsorship matters most, then on-platform.
  const badge = video.sponsored
    ? { tone: "rose" as const, text: "Sponsored" }
    : video.onPlatform
      ? { tone: "gold" as const, text: "On platform" }
      : null;
  const kind = video.label && video.label !== "TikTok" ? video.label : null;
  const clean = variant === "clean";
  return (
    <button
      type="button"
      onClick={activate}
      aria-pressed={selectable ? selected : undefined}
      aria-label={selectable ? undefined : `Play video${video.handle ? ` by @${video.handle.replace(/^@/, "")}` : ""}`}
      className={
        clean
          ? `group flex w-full flex-col gap-2 rounded-2xl border bg-white p-2 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink ${
              selected ? "border-ink ring-2 ring-ink" : "border-black/10"
            }`
          : `group flex w-full flex-col gap-2 rounded-chunky border-2 border-ink bg-bright-snow p-2 text-left shadow-brutal-sm transition-[transform,box-shadow] duration-100 hover:-translate-y-[2px] hover:shadow-brutal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
              selected ? "ring-2 ring-ink ring-offset-2" : ""
            }`
      }
    >
      <div
        className={`relative w-full overflow-hidden ${clean ? "rounded-xl" : "rounded-lg border-2 border-ink"}`}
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
          <div className="flex aspect-[9/16] w-full items-center justify-center bg-cool-sky-900 text-xs font-bold text-cool-sky-300">
            No preview
          </div>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-ink/0 text-sm font-black text-white opacity-0 transition group-hover:bg-ink/30 group-hover:opacity-100 group-focus-visible:bg-ink/30 group-focus-visible:opacity-100">
          {selectable ? (
            selected ? "Selected" : "Select"
          ) : (
            <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-white bg-ink">
              <svg viewBox="0 0 24 24" className="ml-0.5 h-4 w-4" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l12-7.5z" />
              </svg>
            </span>
          )}
        </span>
        {selectable && (
          <span
            className={`absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-ink ${
              selected ? "bg-ink text-white" : "bg-white text-ink"
            }`}
            aria-hidden="true"
          >
            {selected ? (
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            ) : null}
          </span>
        )}
        {stats.length > 0 && (
          <span className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
            {stats.map((stat) => (
              <span
                key={stat.key}
                aria-label={stat.label}
                className="inline-flex items-center gap-1 rounded-md bg-ink/80 px-1.5 py-0.5 text-[11px] font-bold text-white"
              >
                {stat.icon}
                {stat.value}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 px-0.5">
        {(video.handle || (size === "md" && badge)) && (
          <div className="flex flex-wrap items-center justify-between gap-1">
            {video.handle && (
              // Long names/handles truncate instead of running out of the tile.
              <span className="flex min-w-0 flex-1 flex-col" title={`@${video.handle.replace(/^@/, "")}`}>
                {video.name ? (
                  <>
                    <span className="truncate text-xs font-black text-ink">{video.name}</span>
                    <span className="truncate text-[11px] font-bold text-cool-sky-300">
                      @{video.handle.replace(/^@/, "")}
                    </span>
                  </>
                ) : (
                  <span className="truncate text-xs font-black text-ink">@{video.handle.replace(/^@/, "")}</span>
                )}
              </span>
            )}
            {size === "md" && badge && (
              <Badge tone={badge.tone} className="px-1.5 py-0.5 text-[10px]">
                {badge.text}
              </Badge>
            )}
          </div>
        )}
        {size === "md" && (kind || video.caption) && (
          <p className="line-clamp-2 text-xs text-cool-sky-200">
            {kind && <span className="font-bold text-ink">{kind}</span>}
            {kind && video.caption ? " · " : null}
            {video.caption}
          </p>
        )}
      </div>
    </button>
  );
}

const statIconProps = {
  viewBox: "0 0 24 24",
  className: "h-3 w-3",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function EyeIcon() {
  return (
    <svg {...statIconProps}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg {...statIconProps}>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg {...statIconProps}>
      <path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" />
    </svg>
  );
}

/** Modal with the platform's embedded player (falls back to a link). */
export function VideoModal({ video, onClose }: { video: UgcVideo | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!video) return;
    closeRef.current?.focus();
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
          <span className="min-w-0 truncate text-sm font-black text-ink">
            {video.name && video.handle
              ? `${video.name} · @${video.handle.replace(/^@/, "")}`
              : video.handle
                ? `@${video.handle.replace(/^@/, "")}`
                : "Creator video"}
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 items-center justify-center rounded-chunky border-2 border-ink bg-bright-snow px-3 text-xs font-bold text-ink shadow-brutal-sm transition-[transform,box-shadow,background-color] duration-100 hover:bg-cool-sky-900 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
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
