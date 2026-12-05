import type { CSSProperties } from "react";

import { PortfolioLinkCard } from "~/components/landing/phone";

/**
 * "One portfolio per brand": two rows of the same creator's portfolio
 * link cards, each tailored to a different local brand (different covers
 * up front), sliding in opposite directions as the section scrolls past
 * (`--p` via `data-progress="view"`). At rest they sit centred. Decorative.
 */

const ROWS = [
  [
    { brand: "Corner Bakery", accent: "bg-royal-gold-500" },
    { brand: "Luna Café", accent: "bg-sky-blue-500" },
    { brand: "Ridgewood Gym", accent: "bg-rose-kiss-500" },
    { brand: "Thread Vintage", accent: "bg-cool-sky-500" },
    { brand: "Night Market", accent: "bg-royal-gold-500" },
  ],
  [
    { brand: "Bloom Florist", accent: "bg-rose-kiss-500" },
    { brand: "Astoria Books", accent: "bg-cool-sky-500" },
    { brand: "Pho 30", accent: "bg-royal-gold-500" },
    { brand: "Glow Studio", accent: "bg-sky-blue-500" },
    { brand: "Sunnyside Deli", accent: "bg-rose-kiss-500" },
  ],
];

/**
 * The hero and How it works screens show covers 0–8, so the deck starts
 * after them and gives each card its own 3 covers (10 cards → 30 videos).
 * With fewer covers in the manifest, `post()` wraps around.
 */
const DECK_START = 9;
const PER_CARD = 3;

export function PortfolioDeck() {
  return (
    <div
      aria-hidden
      data-progress="view"
      className="cc-deck relative mt-12 flex flex-col gap-6 py-4"
    >
      {ROWS.map((row, r) => (
        <div
          key={r}
          className="relative left-1/2 w-max [transform:translateX(-50%)]"
        >
          <div
            className="cc-deck-row flex gap-6"
            style={{ "--dir": r === 0 ? 1 : -1 } as CSSProperties}
          >
            {row.map((card, i) => (
              <PortfolioLinkCard
                key={card.brand}
                brand={card.brand}
                accent={card.accent}
                offset={DECK_START + (r * row.length + i) * PER_CARD}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
