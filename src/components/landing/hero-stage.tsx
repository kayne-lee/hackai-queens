import type { ReactNode } from "react";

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
 * and the brand-tailored portfolio link it turns into, plus the warm intro
 * that gets it seen. Layers rise in once on load and then hold still; the
 * marching arrow is the only idle motion. Decorative.
 */

function Layer({
  delay,
  className,
  children,
}: {
  delay: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("absolute", className)}>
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
      <Layer delay={240} className="top-0 left-0 md:left-[6%]">
        <div className="-rotate-3">
          <PhoneFrame dark className="w-48 sm:w-60">
            <TikTokVideoScreen i={0} />
          </PhoneFrame>
        </div>
      </Layer>

      {/* The transformation. */}
      <Layer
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
        <span className="rounded-chunky border-ink bg-bright-snow shadow-brutal absolute top-[-0.5rem] left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center border-2">
          <BrandMark className="h-9 w-9" />
        </span>
      </Layer>

      {/* The output: a portfolio made for one brand. */}
      <Layer
        delay={520}
        className="top-[17rem] right-0 sm:top-24 md:right-[6%]"
      >
        <div className="rotate-2">
          <PortfolioLinkCard brand="Corner Bakery" className="w-64 sm:w-80" />
        </div>
      </Layer>

      {/* The warm intro that gets the portfolio seen. */}
      <Layer
        delay={640}
        className="bottom-10 left-1/2 hidden -translate-x-1/2 sm:block"
      >
        <div className="rounded-chunky border-ink bg-rose-kiss-500 text-ink shadow-brutal border-2 px-3 py-2">
          <p className="text-[10px] font-black tracking-[0.14em] uppercase">
            Warm intro found
          </p>
          <p className="text-sm font-black">Corner Bakery, via @jules.k</p>
        </div>
      </Layer>
    </div>
  );
}
