import type { CSSProperties, ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import {
  PhoneFrame,
  PortfolioLinkCard,
  TikTokVideoScreen,
} from "~/components/landing/phone";
import { cn } from "~/lib/utils";

/**
 * Hero product shot, "TikTok in, portfolio out": the creator's real TikTok
 * playing on a phone, a marching dashed arrow through the Creator Circle mark,
 * and the brand-tailored portfolio link it turns into. Stickers (match score,
 * warm intro) slap on top. Every layer drifts at its own `--depth` as the
 * page scrolls (`--p` set by the hero section's `data-progress="scroll"`).
 * Decorative.
 */

function Layer({
  depth,
  delay,
  className,
  children,
}: {
  depth: number;
  delay: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("cc-parallax absolute", className)}
      style={{ "--depth": depth } as CSSProperties}
    >
      <div className="cc-rise" style={{ animationDelay: `${delay}ms` }}>
        {children}
      </div>
    </div>
  );
}

export function HeroStage() {
  return (
    <div
      aria-hidden
      className="relative mx-auto mt-14 h-[28rem] max-w-5xl sm:h-[36rem]"
    >
      {/* The input: their TikTok, as it plays today. */}
      <Layer
        depth={0.35}
        delay={240}
        className="top-0 left-1 sm:left-[8%] md:left-[12%]"
      >
        <div className="-rotate-6">
          <PhoneFrame dark className="w-48 sm:w-60">
            <TikTokVideoScreen i={0} />
          </PhoneFrame>
        </div>
      </Layer>

      {/* The transformation. */}
      <Layer
        depth={0.6}
        delay={420}
        className="top-40 left-[38%] hidden w-[24%] md:block"
      >
        <svg viewBox="0 0 240 120" className="w-full overflow-visible">
          <path
            d="M6 70 C 70 10, 160 10, 222 58"
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth={4}
            strokeLinecap="round"
            className="cc-march"
          />
          <path
            d="M204 40 L 226 60 L 198 70"
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="cc-wobble rounded-chunky border-ink bg-bright-snow shadow-brutal absolute top-[-0.5rem] left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center border-2">
          <BrandMark className="h-9 w-9" />
        </span>
      </Layer>

      {/* The output: a portfolio made for one brand. */}
      <Layer
        depth={0.95}
        delay={520}
        className="top-[17rem] right-0 sm:top-24 sm:right-[4%] md:right-[6%]"
      >
        <div className="rotate-2">
          <PortfolioLinkCard brand="Corner Bakery" className="w-64 sm:w-80" />
        </div>
      </Layer>

      {/* Stickers. */}
      <Layer
        depth={1.5}
        delay={640}
        className="top-2 right-2 sm:top-0 sm:right-[10%]"
      >
        <span className="cc-wobble border-ink bg-royal-gold-500 text-ink shadow-brutal flex h-24 w-24 flex-col items-center justify-center rounded-full border-2 text-center sm:h-28 sm:w-28">
          <span className="text-2xl leading-none font-black sm:text-3xl">
            92%
          </span>
          <span className="mt-0.5 text-[9px] leading-tight font-black tracking-wide uppercase">
            match
            <br />
            Corner Bakery
          </span>
        </span>
      </Layer>

      <Layer
        depth={1.15}
        delay={720}
        className="bottom-10 left-6 hidden sm:block md:left-[30%]"
      >
        <div className="cc-float rounded-chunky border-ink bg-rose-kiss-500 text-ink shadow-brutal -rotate-3 border-2 px-3 py-2">
          <p className="text-[10px] font-black tracking-[0.14em] uppercase">
            Warm intro found
          </p>
          <p className="text-sm font-black">@jules.k → Corner Bakery</p>
        </div>
      </Layer>
    </div>
  );
}
