import type { CSSProperties } from "react";

import { Avatar } from "~/components/landing/phone";
import { cn } from "~/lib/utils";

/**
 * "Your circle → warm intros", drawn as a literal circle: the creator sits in
 * the middle and their mutuals orbit (slow idle spin + extra spin from
 * scroll, `--p` via `data-progress="view"`). Chips counter-rotate so they
 * stay upright. Mutuals who have worked with local brands pulse, and the
 * intro tickets they unlock stamp in beside the orbit as it scrolls in.
 * The orbit is decorative; the tickets repeat its information as text.
 */

const MUTUALS = [
  { handle: "@jules.k", tone: "bg-royal-gold-500", hot: true },
  { handle: "@dee.bakes", tone: "bg-sky-blue-500" },
  { handle: "@nico.fit", tone: "bg-cool-sky-500", hot: true },
  { handle: "@sam.films", tone: "bg-bright-snow" },
  { handle: "@lena.mua", tone: "bg-sky-blue-500" },
  { handle: "@ari.thrifts", tone: "bg-rose-kiss-500", hot: true },
  { handle: "@kai.eats", tone: "bg-bright-snow" },
  { handle: "@theo.runs", tone: "bg-royal-gold-400" },
];

const INTROS = [
  {
    via: "@jules.k",
    brand: "Corner Bakery",
    note: "Posted 3 videos for them",
    tone: "bg-royal-gold-500",
  },
  {
    via: "@nico.fit",
    brand: "Ridgewood Gym",
    note: "Ran their spring promo",
    tone: "bg-cool-sky-500",
  },
  {
    via: "@ari.thrifts",
    brand: "Thread Vintage",
    note: "Monthly try-on series",
    tone: "bg-rose-kiss-500",
  },
];

export function CircleFlow() {
  return (
    <div className="mt-12 grid items-center gap-12 md:grid-cols-[1.1fr_1fr] md:gap-10">
      <div
        aria-hidden
        data-progress="view"
        className="cc-orbit-stage relative mx-auto aspect-square w-[78%] max-w-[26rem] sm:w-full"
      >
        {/* Rings */}
        <span className="border-ink/30 absolute inset-[6%] rounded-full border-2 border-dashed" />
        <span className="border-ink/15 absolute inset-[24%] rounded-full border-2" />

        {/* The creator */}
        <div className="absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-center">
          <div className="cc-node-pulse rounded-full">
            <Avatar className="shadow-brutal h-24 w-24 text-2xl sm:h-28 sm:w-28" />
          </div>
          <span className="border-ink bg-bright-snow text-ink shadow-brutal-sm mt-2 inline-block rounded-md border-2 px-2 py-0.5 text-xs font-black">
            You
          </span>
        </div>

        {/* Mutuals in orbit */}
        <div className="cc-orbit absolute inset-0">
          {MUTUALS.map((m, i) => (
            <div
              key={m.handle}
              className="cc-orbit-slot absolute top-1/2 left-1/2 h-0 w-0"
              style={
                { "--a": `${(360 / MUTUALS.length) * i}deg` } as CSSProperties
              }
            >
              <div className="cc-orbit-upright relative h-0 w-0">
                <span
                  className={cn(
                    "border-ink text-ink shadow-brutal-sm absolute top-0 left-0 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-xs font-black whitespace-nowrap",
                    m.tone,
                    m.hot && "cc-hot",
                  )}
                >
                  {m.handle}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ol className="flex flex-col gap-4">
        {INTROS.map((intro, i) => (
          <li
            key={intro.brand}
            data-reveal="stamp-r"
            style={{ "--reveal-delay": `${i * 140}ms` } as CSSProperties}
            className="rounded-chunky border-ink bg-bright-snow text-ink shadow-brutal relative flex items-stretch overflow-hidden border-2"
          >
            <span
              className={cn(
                "border-ink flex w-16 shrink-0 items-center justify-center border-r-2 border-dashed text-2xl font-black",
                intro.tone,
              )}
            >
              {intro.brand[0]}
            </span>
            <div className="min-w-0 flex-1 p-3.5">
              <p className="text-cool-sky-300 text-[10px] font-black tracking-[0.14em] uppercase">
                Warm intro via {intro.via}
              </p>
              <p className="mt-0.5 text-lg leading-tight font-black">
                {intro.brand}
              </p>
              <p className="text-cool-sky-200 text-xs font-bold">
                {intro.note}
              </p>
            </div>
            <span className="hidden items-center pr-3.5 sm:flex">
              <span className="border-ink bg-royal-gold-500 shadow-brutal-sm rounded-lg border-2 px-2 py-1 text-xs font-black">
                Draft intro
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
