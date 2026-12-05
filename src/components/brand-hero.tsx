import type { CSSProperties } from "react";

import { BRAND } from "~/components/brand";
import { Badge } from "~/components/ui/badge";

/**
 * Animated landing hero: a faster (~1.3s) take on `public/brand/intro.html`.
 * Pure CSS (keyframes in globals.css under "Brand hero intro"), so it stays a
 * server component and re-plays whenever the hero mounts. Every animated
 * element's resting style is its final frame, so `prefers-reduced-motion`
 * simply switches the animations off.
 */

// Arc paths from public/brand/mark.svg (viewBox 0 0 136 136).
const ARC_A =
  "M0.5 80.5H26A58 58 0 0 0 84 22.5V4.5H56V22.5A30 30 0 0 1 26 52.5H0.5Z";
const ARC_B =
  "M135.5 55.5H109A58 58 0 0 0 51 113.5V131.5H79V113.5A30 30 0 0 1 109 83.5H135.5Z";

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function Arc({ d, fill, id }: { d: string; fill: string; id: "a" | "b" }) {
  return (
    <svg
      viewBox="-2 -2 145 145"
      className={`cc-arc cc-arc-${id} absolute inset-0 h-full w-full overflow-visible`}
    >
      <path
        d={d}
        className="cc-arc-shadow"
        fill="#082338"
        stroke="#082338"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill={fill}
        stroke="#082338"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandHero() {
  // Split by word so the name can wrap on narrow screens; letter index `i`
  // keeps one continuous drop-in stagger across both words.
  const words = BRAND.name.split(" ");
  const wordStart = words.map((_, w) =>
    words.slice(0, w).reduce((n, word) => n + word.length, 0),
  );

  return (
    <div className="cc-hero relative mx-auto max-w-3xl text-center">
      <div className="cc-pop-down inline-block" style={delay(1050)}>
        <Badge
          tone="gold"
          className="px-3 py-1.5 text-sm normal-case tracking-[0.02em]"
        >
          <span className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-rose-kiss-500" />
          {BRAND.promise}
        </Badge>
      </div>

      {/* The h1 carries both the name and the value prop, so heading
          navigation and search read "Creator Circle: Turn your circle into
          brand deals." The animated mark and letters are decorative. */}
      <h1 className="mt-8">
        <span className="sr-only">{BRAND.name}: </span>
        <span className="flex flex-col items-center justify-center gap-4 md:flex-row md:gap-6">
          <span
            aria-hidden
            className="cc-mark relative block h-14 w-14 shrink-0 sm:h-20 sm:w-20 md:h-24 md:w-24"
          >
            <span className="pointer-events-none absolute inset-0">
              {Array.from({ length: 8 }, (_, i) => (
                <span
                  key={i}
                  className="cc-ray"
                  style={{ "--a": `${i * 45}deg` } as CSSProperties}
                />
              ))}
            </span>
            <Arc d={ARC_A} fill="#5AA9E6" id="a" />
            <Arc d={ARC_B} fill="#FF6392" id="b" />
          </span>

          <span
            aria-hidden
            className="flex flex-wrap justify-center gap-x-[0.26em] gap-y-[0.08em] text-[clamp(2.5rem,11vw,4.5rem)] font-black leading-none tracking-[-0.035em] text-ink"
          >
            {words.map((word, w) => (
              <span key={w} className="inline-flex whitespace-nowrap">
                {[...word].map((char, c) => {
                  const i = wordStart[w]! + c;
                  return (
                    <span
                      key={c}
                      className="cc-letter inline-block"
                      style={
                        {
                          ...delay(450 + i * 22),
                          "--tilt": `${((i * 37) % 30) - 15}deg`,
                        } as CSSProperties
                      }
                    >
                      {char}
                    </span>
                  );
                })}
              </span>
            ))}
          </span>
        </span>

        <span
          className="cc-rise mt-6 block text-2xl font-bold tracking-tight text-ink sm:text-4xl"
          style={delay(700)}
        >
          Turn your circle into{" "}
          <span className="cc-highlight relative isolate inline-block whitespace-nowrap px-2">
            brand deals.
          </span>
        </span>
      </h1>
    </div>
  );
}
