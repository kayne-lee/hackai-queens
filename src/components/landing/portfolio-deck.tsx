import type { CSSProperties } from "react";

import { PortfolioLinkCard } from "~/components/landing/phone";

/**
 * "A portfolio for every pitch": two rows of the same creator's portfolio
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
              <div
                key={card.brand}
                className={i % 2 ? "rotate-2" : "-rotate-2"}
              >
                <PortfolioLinkCard
                  brand={card.brand}
                  accent={card.accent}
                  offset={r * 5 + i * 2}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
