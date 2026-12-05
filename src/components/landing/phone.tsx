/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";

import media from "~/components/landing/tiktok-media.json";
import { cn } from "~/lib/utils";

/**
 * Landing-page device + screen mockups, filled with the demo creator's real
 * TikTok media (`tiktok-media.json` + `public/landing/tiktok/`, refreshed by
 * `bun scripts/landing-media.ts`). When the manifest has no posts yet,
 * covers fall back to palette gradient tiles, so nothing ever breaks.
 * Everything here is decorative: callers render it inside `aria-hidden`.
 */

type Post = {
  src: string;
  caption: string;
  views: number | null;
  likes: number | null;
};
type Media = {
  handle: string;
  name: string;
  followers: number | null;
  avatar: string | null;
  posts: Post[];
};
const M = media as Media;

export const CREATOR = {
  handle: M.handle,
  name: M.name,
  avatar: M.avatar,
  followers: M.followers,
  initials: M.name.slice(0, 2).toUpperCase(),
};

/** Compact counts: 1234 → "1.2K". */
export function count(n: number | null | undefined, fallback = "—") {
  if (n == null) return fallback;
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

const TONES = [
  "from-royal-gold-400 to-rose-kiss-500",
  "from-cool-sky-400 to-cool-sky-600",
  "from-rose-kiss-400 to-rose-kiss-600",
  "from-sky-blue-400 to-cool-sky-500",
];
const FALLBACK_VIEWS = [
  48_200, 31_000, 22_400, 19_100, 12_800, 9_400, 27_300, 40_600,
];

/** Post `i` (wrapping), real when available. */
export function post(i: number) {
  const real = M.posts.length ? M.posts[i % M.posts.length] : undefined;
  return {
    src: real?.src ?? null,
    caption: real?.caption ?? "first bite at the new bakery on 30th ave 🥐",
    views: real?.views ?? FALLBACK_VIEWS[i % FALLBACK_VIEWS.length]!,
    likes:
      real?.likes ?? Math.round(FALLBACK_VIEWS[i % FALLBACK_VIEWS.length]! / 9),
    tone: TONES[i % TONES.length]!,
  };
}

/** A video cover: the real image, else a gradient tile. Fills its box. */
export function Cover({ i, className }: { i: number; className?: string }) {
  const p = post(i);
  return p.src ? (
    <img
      src={p.src}
      alt=""
      loading="lazy"
      draggable={false}
      className={cn("h-full w-full object-cover", className)}
    />
  ) : (
    <div className={cn("h-full w-full bg-linear-to-br", p.tone, className)} />
  );
}

export function Avatar({ className }: { className?: string }) {
  return CREATOR.avatar ? (
    <img
      src={CREATOR.avatar}
      alt=""
      draggable={false}
      className={cn("border-ink rounded-full border-2 object-cover", className)}
    />
  ) : (
    <span
      className={cn(
        "border-ink bg-rose-kiss-400 text-ink flex items-center justify-center rounded-full border-2 font-black",
        className,
      )}
    >
      {CREATOR.initials}
    </span>
  );
}

/**
 * Our device: a flat ink slab with a hard offset shadow and chunky side
 * buttons. Deliberately not photoreal, so it sits with the neobrutalist UI.
 */
export function PhoneFrame({
  children,
  className,
  dark = false,
}: {
  children: ReactNode;
  className?: string;
  /** Light status bar for full-bleed video screens. */
  dark?: boolean;
}) {
  return (
    <div
      className={cn(
        "border-ink bg-ink shadow-brutal-lg relative aspect-[9/19] w-60 rounded-[2.6rem] border-2 p-[7px]",
        className,
      )}
    >
      <span className="border-ink bg-royal-gold-500 absolute top-[22%] -left-[5px] h-10 w-[5px] rounded-l-md border-2 border-r-0" />
      <span className="border-ink bg-royal-gold-500 absolute top-[33%] -left-[5px] h-14 w-[5px] rounded-l-md border-2 border-r-0" />
      <span className="border-ink bg-rose-kiss-500 absolute top-[28%] -right-[5px] h-20 w-[5px] rounded-r-md border-2 border-l-0" />
      <div
        className={cn(
          "relative flex h-full flex-col overflow-hidden rounded-[2.1rem]",
          dark ? "bg-ink text-bright-snow" : "bg-bright-snow text-ink",
        )}
      >
        <div
          className={cn(
            "absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 pt-2 text-[10px] font-black",
            dark ? "text-bright-snow" : "text-ink",
          )}
        >
          <span>9:41</span>
          <span className="bg-ink ring-ink h-[18px] w-[68px] rounded-full ring-2" />
          <span className="flex items-end gap-0.5">
            <span className="h-1.5 w-1 rounded-sm bg-current" />
            <span className="h-2 w-1 rounded-sm bg-current" />
            <span className="h-2.5 w-1 rounded-sm bg-current" />
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

const Icon = {
  heart: (
    <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.4 3 5 6.4 5c2 0 3.4 1.1 4.1 2.3h3C14.2 6.1 15.6 5 17.6 5 21 5 23.1 8.4 21.6 11.7 19.5 16.4 12 21 12 21z" />
  ),
  chat: (
    <path d="M12 3C6.5 3 2 6.8 2 11.4c0 2.4 1.2 4.6 3.2 6.1L4.5 21l4.2-2.1c1 .3 2.1.4 3.3.4 5.5 0 10-3.8 10-8.4S17.5 3 12 3z" />
  ),
  share: (
    <path d="M14 4l8 7.5-8 7.5v-4.6C8.5 14.4 5 16 2 20c1-5.6 4.4-10.4 12-11.4V4z" />
  ),
  bookmark: <path d="M6 3h12v18l-6-4.5L6 21V3z" />,
};

/** Small filled play triangle for view counts on cover thumbs. */
function PlayIcon() {
  return (
    <svg
      viewBox="0 0 8 8"
      aria-hidden
      className="inline-block h-[0.85em] w-[0.85em] fill-current align-[-0.1em]"
    >
      <path d="M1.5 1v6l5-3z" />
    </svg>
  );
}

function RailButton({
  icon,
  label,
}: {
  icon: keyof typeof Icon;
  label: string;
}) {
  return (
    <span className="flex flex-col items-center gap-0.5">
      <svg viewBox="0 0 24 24" className="fill-bright-snow h-6 w-6 drop-shadow-[0_1px_2px_rgb(8_35_56/0.7)]">
        {Icon[icon]}
      </svg>
      <span className="text-[9px] font-black [text-shadow:0_1px_2px_rgb(8_35_56/0.7)]">
        {label}
      </span>
    </span>
  );
}

/** A TikTok "For You" video, playing: full-bleed cover + right rail. */
export function TikTokVideoScreen({ i = 0 }: { i?: number }) {
  const p = post(i);
  return (
    <div className="relative flex-1">
      <Cover i={i} className="absolute inset-0" />
      <div className="from-ink/50 to-ink/80 absolute inset-0 bg-linear-to-b via-transparent" />
      <div className="absolute inset-x-0 top-8 flex justify-center gap-4 text-[11px] font-black">
        <span className="opacity-60">Following</span>
        <span className="border-bright-snow border-b-2 pb-0.5">For You</span>
      </div>
      <div className="absolute right-2.5 bottom-16 flex flex-col items-center gap-3">
        <span className="relative mb-1">
          <Avatar className="border-bright-snow h-9 w-9 text-xs" />
          <span className="bg-rose-kiss-500 text-bright-snow absolute -bottom-1.5 left-1/2 flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full text-[10px] leading-none font-black">
            +
          </span>
        </span>
        <RailButton icon="heart" label={count(p.likes)} />
        <RailButton icon="chat" label={count(Math.round(p.likes / 14))} />
        <RailButton icon="bookmark" label={count(Math.round(p.likes / 6))} />
        <RailButton icon="share" label="Share" />
      </div>
      <div className="absolute inset-x-3 bottom-4 pr-12">
        <p className="text-xs font-black">{CREATOR.handle}</p>
        <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug">
          {p.caption}
        </p>
        <p className="mt-1.5 flex items-center gap-1 text-[9px] font-bold opacity-80">
          ♫ original sound · {CREATOR.name}
        </p>
      </div>
      <div className="bg-bright-snow/30 absolute inset-x-0 bottom-0 h-[3px]">
        <div className="cc-playhead bg-bright-snow h-full" />
      </div>
    </div>
  );
}

/** The creator's TikTok profile: header, stats, real cover grid. */
export function TikTokProfileScreen({
  importing = false,
}: {
  importing?: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col pt-8">
      <div className="flex flex-col items-center px-3 text-center">
        <Avatar className="h-14 w-14 text-base" />
        <p className="mt-1.5 text-sm font-black">{CREATOR.handle}</p>
        <div className="text-cool-sky-300 mt-1.5 flex gap-4 text-center text-[9px] font-bold">
          <span>
            <span className="text-ink block text-xs font-black">
              {count(CREATOR.followers, "12.4K")}
            </span>
            Followers
          </span>
          <span>
            <span className="text-ink block text-xs font-black">
              {count(post(0).likes * 40)}
            </span>
            Likes
          </span>
          <span>
            <span className="text-ink block text-xs font-black">
              {Math.max(M.posts.length, 8)}+
            </span>
            Videos
          </span>
        </div>
        <span
          className={cn(
            "border-ink shadow-brutal-sm mt-2 rounded-lg border-2 px-2.5 py-1 text-[10px] font-black",
            importing ? "bg-cool-sky-500" : "bg-royal-gold-500",
          )}
        >
          {importing
            ? "Importing to Creator Circle…"
            : "Import to Creator Circle"}
        </span>
      </div>
      <div className="bg-ink/10 mt-3 grid grid-cols-3 gap-px">
        {Array.from({ length: 9 }, (_, i) => (
          <div
            key={i}
            className="cc-step-thumb bg-cool-sky-800 relative aspect-[3/4] overflow-hidden"
            style={{ transitionDelay: `${120 + i * 70}ms` }}
          >
            <Cover i={i} />
            <span className="text-bright-snow absolute bottom-0.5 left-1 text-[8px] font-black drop-shadow">
              <PlayIcon /> {count(post(i).views)}
            </span>
            {importing ? (
              <span className="cc-step-check border-ink bg-royal-gold-500 text-ink absolute top-1 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border">
                <svg
                  viewBox="0 0 8 8"
                  aria-hidden
                  className="h-2 w-2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="square"
                >
                  <path d="M1.5 4.2 3.2 5.8 6.5 2.2" />
                </svg>
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const MUTUAL_ROWS = [
  {
    handle: "@jules.k",
    brand: "Corner Bakery",
    tone: "bg-royal-gold-500",
    hot: true,
  },
  { handle: "@nico.fit", brand: "Ridgewood Gym", tone: "bg-cool-sky-500" },
  { handle: "@ari.thrifts", brand: "Thread Vintage", tone: "bg-rose-kiss-500" },
];

/** Warm intros found among the creator's mutuals, with a drafted message. */
export function IntrosScreen() {
  return (
    <div className="flex flex-1 flex-col px-3.5 pt-9 pb-4">
      <p className="text-cool-sky-300 text-xs font-bold">
        Warm intros
      </p>
      <p className="mt-1 text-base leading-tight font-black">
        3 mutuals can help
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {MUTUAL_ROWS.map((row) => (
          <li
            key={row.handle}
            className={cn(
              "border-ink flex items-center gap-2 rounded-lg border-2 p-1.5",
              row.hot ? "bg-royal-gold-500 shadow-brutal-sm" : "bg-bright-snow",
            )}
          >
            <span
              className={cn(
                "border-ink h-6 w-6 shrink-0 rounded-full border-2",
                row.tone,
              )}
            />
            <span className="min-w-0 text-[10px] leading-tight">
              <span className="block font-black">{row.handle}</span>
              <span className="block font-bold opacity-70">
                worked with {row.brand}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="cc-step-draft border-ink bg-bright-snow shadow-brutal-sm mt-auto rounded-lg border-2 p-2 text-[10px] leading-snug font-bold">
        <span className="font-black">Draft:</span> Hey Jules! Would you mind
        introducing me to Corner Bakery? I make food videos around Queens…
      </div>
    </div>
  );
}

/** The finished, brand-tailored portfolio inside the phone. */
export function PortfolioScreen({
  brand = "Corner Bakery",
}: {
  brand?: string;
}) {
  return (
    <div className="flex flex-1 flex-col px-3.5 pt-9 pb-4">
      <div className="flex items-center gap-2.5">
        <Avatar className="h-11 w-11 text-sm" />
        <div className="min-w-0">
          <p className="truncate text-sm leading-tight font-black">
            {CREATOR.name}
          </p>
          <p className="text-cool-sky-300 truncate text-[10px] font-bold">
            {CREATOR.handle} · {count(CREATOR.followers, "12.4K")} followers
          </p>
        </div>
      </div>
      <span className="border-ink bg-royal-gold-500 mt-2.5 self-start rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black">
        Made for {brand}
      </span>
      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="border-ink relative aspect-[3/4] overflow-hidden rounded-lg border-2"
          >
            <Cover i={i} />
            <span className="bg-ink/80 text-bright-snow absolute bottom-1 left-1 rounded px-1 text-[8px] font-black">
              <PlayIcon /> {count(post(i).views)}
            </span>
          </div>
        ))}
      </div>
      <span className="border-ink bg-cool-sky-500 shadow-brutal-sm mt-auto block rounded-lg border-2 py-1.5 text-center text-[10px] font-black">
        Request a collab
      </span>
    </div>
  );
}

/**
 * A portfolio as a shareable link card (browser-window chrome, not a phone),
 * used by the hero and the sliding deck.
 */
export function PortfolioLinkCard({
  brand,
  offset = 0,
  accent = "bg-royal-gold-500",
  className,
}: {
  brand: string;
  /** Which covers to lead with (each brand sees a different order). */
  offset?: number;
  accent?: string;
  className?: string;
}) {
  const slug = CREATOR.handle.replace("@", "").replace(/[^a-z0-9]/gi, "");
  return (
    <div
      className={cn(
        "rounded-chunky border-ink bg-bright-snow text-ink shadow-brutal-lg w-72 overflow-hidden border-2",
        className,
      )}
    >
      <div className="border-ink bg-cool-sky-900 flex items-center gap-1.5 border-b-2 px-3 py-2">
        <span className="border-ink bg-rose-kiss-500 h-2.5 w-2.5 rounded-full border-2" />
        <span className="border-ink bg-royal-gold-500 h-2.5 w-2.5 rounded-full border-2" />
        <span className="border-ink bg-cool-sky-500 h-2.5 w-2.5 rounded-full border-2" />
        <span className="border-ink bg-bright-snow ml-1.5 min-w-0 flex-1 truncate rounded-md border-2 px-2 py-0.5 text-[10px] font-bold">
          creatorcircle.app/p/{slug}-{brand.split(" ")[0]!.toLowerCase()}
        </span>
      </div>
      <div className="p-3">
        <div className="flex items-center gap-2">
          <Avatar className="h-9 w-9 text-xs" />
          <div className="min-w-0">
            <p className="truncate text-sm leading-tight font-black">
              {CREATOR.name}
            </p>
            <p className="text-cool-sky-300 truncate text-[10px] font-bold">
              {CREATOR.handle}
            </p>
          </div>
          <span
            className={cn(
              "border-ink ml-auto shrink-0 rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black",
              accent,
            )}
          >
            For {brand}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((k) => (
            <div
              key={k}
              className="border-ink relative aspect-[3/4] overflow-hidden rounded-md border-2"
            >
              <Cover i={offset + k} />
              <span className="text-bright-snow absolute bottom-0.5 left-1 text-[8px] font-black drop-shadow">
                <PlayIcon /> {count(post(offset + k).views)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
