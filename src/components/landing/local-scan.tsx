import type { CSSProperties, ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * "Local brands that already work with creators": the second way in, for
 * creators with no mutual connection to a brand.
 *
 * md and up it's pinned scrollytelling (`data-progress="pin"`, 3 steps, CSS
 * "Local scan" in globals.css): the copy holds still on the right while the
 * city map on the left pans from one spot that already works with creators
 * to the next (a café, a dessert spot, a restaurant). The category chip,
 * highlighted pin and spot card switch with it. The map is a window onto a
 * larger layer; each scene translates the layer so its pin lands at
 * `FOCUS`. Phones, no-JS and reduced motion get the first scene, static.
 * Live counts come from `LocalBusiness` via page.tsx. Decorative map; the
 * steps say the same thing in text.
 */

/** The layer is this many times the size of the visible map. */
const LAYER = 1.8;
/** Where the active pin lands in the visible map (left %, top %). */
const FOCUS: [number, number] = [28, 40];

type Spot = {
  name: string;
  place: string;
  category: "Cafés" | "Desserts" | "Restaurants";
  /** Pin position on the layer (left %, top %). */
  at: [number, number];
  evidence: string;
  contact: string;
  videos: { handle: string; views: string; tone: string }[];
  icon: "cup" | "cake" | "bowl";
};

const SPOTS: Spot[] = [
  {
    name: "Luna Café",
    place: "Café on Princess Street",
    category: "Cafés",
    at: [30, 34],
    evidence: "4 creators posted · 1 paid partnership",
    contact: "Email found on their website",
    icon: "cup",
    videos: [
      { handle: "@kai.eats", views: "18K", tone: "from-royal-gold-500 to-rose-kiss-500" },
      { handle: "@dee.bakes", views: "6.2K", tone: "from-sky-blue-500 to-cool-sky-500" },
      { handle: "@jules.k", views: "41K", tone: "from-rose-kiss-500 to-royal-gold-500" },
    ],
  },
  {
    name: "Sugar & Co.",
    place: "Dessert spot on Brock Street",
    category: "Desserts",
    at: [55, 26],
    evidence: "3 creators posted · 2 gifted collabs",
    contact: "Phone number from their map listing",
    icon: "cake",
    videos: [
      { handle: "@dee.bakes", views: "22K", tone: "from-rose-kiss-500 to-sky-blue-500" },
      { handle: "@lena.mua", views: "3.9K", tone: "from-royal-gold-500 to-sky-blue-500" },
      { handle: "@kai.eats", views: "9.1K", tone: "from-cool-sky-500 to-rose-kiss-500" },
    ],
  },
  {
    name: "Pho 30",
    place: "Restaurant on King Street",
    category: "Restaurants",
    at: [44, 58],
    evidence: "6 creators posted · #ad on 2 videos",
    contact: "Email found on Google",
    icon: "bowl",
    videos: [
      { handle: "@theo.runs", views: "12K", tone: "from-sky-blue-500 to-royal-gold-500" },
      { handle: "@jules.k", views: "57K", tone: "from-royal-gold-500 to-rose-kiss-500" },
      { handle: "@sam.films", views: "4.4K", tone: "from-rose-kiss-500 to-cool-sky-500" },
    ],
  },
];

/** More spots that work with creators, not opened (layer %). */
const OTHER_HOT: [number, number][] = [
  [16, 20], [70, 44], [22, 70], [82, 22], [64, 72], [36, 82],
];

/** Every mapped spot as a dot, from a fixed seed so SSR matches. */
const DOTS: [number, number][] = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: 280 }, () => [
    Math.round((3 + next() * 94) * 10) / 10,
    Math.round((3 + next() * 82) * 10) / 10,
  ]);
})();

const STREETS_H = [14, 31, 48, 65, 80];
const STREETS_V = [9, 24, 41, 57, 73, 89];

/** Layer translation (in layer %) that puts `at` on `FOCUS`. */
function panTo([x, y]: [number, number]) {
  const max = (1 - 1 / LAYER) * 100;
  const clamp = (v: number) => Math.min(0, Math.max(-max, v));
  return {
    tx: clamp(FOCUS[0] / LAYER - x),
    ty: clamp(FOCUS[1] / LAYER - y),
  };
}

const STEPS = [
  {
    title: "We Map Every Spot",
    body: "Every café, dessert spot and restaurant in your city, from public map data. Chains are left out.",
    tone: "bg-cool-sky-500",
  },
  {
    title: "We Check Who Already Posts",
    body: "Their Instagram collabs and the TikToks that name them, keeping only real creators, paid partnerships included.",
    tone: "bg-royal-gold-500",
  },
  {
    title: "You Get a Way In",
    body: "The creator videos we found, an email or phone number, and a pitch drafted from your own videos. You send it.",
    tone: "bg-rose-kiss-500",
  },
];

export type LocalScanStats = {
  /** Food spots mapped across supported cities. */
  mapped: number;
  /** Spots confirmed or likely to work with creators. */
  ready: number;
  /** Supported cities, e.g. ["Kingston", "Toronto"]. */
  cities: string[];
};

const FOOD_ICON: Record<Spot["icon"], ReactNode> = {
  cup: (
    <path d="M5 9h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9Zm11 1h1.5a2.5 2.5 0 0 1 0 5H16M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3" />
  ),
  cake: (
    <path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7Zm0-4c2 1.5 4 1.5 5.5 0s3.5-1.5 5 0 3.5 1.5 5.5 0M12 11V7m0-3v1" />
  ),
  bowl: (
    <path d="M3 11h18a9 9 0 0 1-18 0Zm5-3c0-1.5 1-2 1-3.5M12 8c0-1.5 1-2 1-3.5M16 8c0-1.5 1-2 1-3.5M9 20h6" />
  ),
};

function Dot({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "border-ink inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2",
        className,
      )}
    />
  );
}

/** One spot, opened up the way the local brands tab shows it. */
function SpotCard({
  spot,
  card,
  className,
}: {
  spot: Spot;
  /** Scene index, for the scroll CSS. */
  card?: number;
  className?: string;
}) {
  return (
    <div
      data-card={card}
      className={cn(
        "rounded-chunky border-ink bg-bright-snow shadow-brutal border-2 p-3.5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink text-base leading-tight font-black">
            {spot.name}
          </p>
          <p className="text-cool-sky-200 text-xs font-bold">{spot.place}</p>
        </div>
        <span className="border-ink bg-rose-kiss-500 text-ink shrink-0 rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black">
          Works with creators
        </span>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        {spot.videos.map((video) => (
          <div
            key={video.handle}
            className={cn(
              "border-ink relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg border-2 bg-linear-to-br",
              video.tone,
            )}
          >
            <svg
              viewBox="0 0 24 24"
              className="text-ink h-7 w-7"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {FOOD_ICON[spot.icon]}
            </svg>
            <span className="bg-ink/80 text-bright-snow absolute inset-x-1 bottom-1 flex flex-col rounded px-1 py-0.5 text-[9px] leading-tight font-black">
              <span className="truncate">{video.handle}</span>
              <span className="opacity-80">{video.views} views</span>
            </span>
          </div>
        ))}
      </div>
      <ul className="text-ink mt-2.5 flex flex-col gap-1 text-xs font-bold">
        <li className="flex items-center gap-1.5">
          <Dot className="bg-royal-gold-500" />
          {spot.evidence}
        </li>
        <li className="flex items-center gap-1.5">
          <Dot className="bg-cool-sky-500" />
          {spot.contact}
        </li>
        <li className="flex items-center gap-1.5">
          <Dot className="bg-rose-kiss-500" />
          Pitch drafted from your videos
        </li>
      </ul>
    </div>
  );
}

function CityMap() {
  const pans = SPOTS.map((spot) => panTo(spot.at));
  const vars = Object.fromEntries(
    pans.flatMap(({ tx, ty }, i) => [
      [`--tx${i}`, `${tx.toFixed(2)}%`],
      [`--ty${i}`, `${ty.toFixed(2)}%`],
    ]),
  ) as CSSProperties;

  return (
    <div
      aria-hidden
      className="rounded-chunky border-ink bg-bright-snow shadow-brutal relative flex flex-col overflow-hidden border-2 md:h-full"
    >
      <div className="border-ink flex items-center justify-between gap-3 border-b-2 px-4 py-2.5">
        <p className="text-ink text-sm font-black">Kingston, ON</p>
        <div className="flex gap-1.5">
          {(["Cafés", "Desserts", "Restaurants"] as const).map((label) => (
            <span
              key={label}
              data-chip={SPOTS.findIndex((s) => s.category === label)}
              className="cc-local-chip border-ink rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black"
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="bg-cool-sky-900 relative aspect-[4/3] overflow-hidden md:aspect-auto md:flex-1">
        {/* The city, bigger than the window; scenes pan it. */}
        <div
          className="cc-map-layer absolute top-0 left-0"
          style={{
            ...vars,
            width: `${LAYER * 100}%`,
            height: `${LAYER * 100}%`,
          }}
        >
          {STREETS_H.map((top) => (
            <span
              key={`h${top}`}
              className="bg-bright-snow absolute inset-x-0 h-2"
              style={{ top: `${top}%` }}
            />
          ))}
          {STREETS_V.map((left) => (
            <span
              key={`v${left}`}
              className="bg-bright-snow absolute inset-y-0 w-2"
              style={{ left: `${left}%` }}
            />
          ))}
          {/* Waterfront */}
          <span className="bg-sky-blue-500 border-ink absolute inset-x-0 bottom-0 h-[10%] border-t-2" />

          {DOTS.map(([left, top], i) => (
            <span
              key={i}
              className="bg-ink/35 absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${left}%`, top: `${top}%` }}
            />
          ))}
          {OTHER_HOT.map(([left, top]) => (
            <span
              key={`${left}-${top}`}
              className="border-ink bg-rose-kiss-500 absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
              style={{ left: `${left}%`, top: `${top}%` }}
            />
          ))}
          {SPOTS.map((spot, i) => (
            <span
              key={spot.name}
              data-pin={i}
              className="cc-local-pin border-ink bg-rose-kiss-500 absolute z-10 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
              style={{ left: `${spot.at[0]}%`, top: `${spot.at[1]}%` }}
            />
          ))}
          {/* Name flag beside the active pin. */}
          {SPOTS.map((spot, i) => (
            <span
              key={`${spot.name}-flag`}
              data-flag={i}
              className="cc-local-flag border-ink bg-bright-snow text-ink shadow-brutal-sm absolute z-10 -translate-y-1/2 rounded-md border-2 px-1.5 py-0.5 text-[11px] font-black whitespace-nowrap"
              style={{ left: `calc(${spot.at[0]}% + 1.25rem)`, top: `${spot.at[1]}%` }}
            >
              {spot.name}
            </span>
          ))}
        </div>

        {/* Spot cards, one per scene, over the map on wider screens. */}
        {SPOTS.map((spot, i) => (
          <SpotCard
            key={spot.name}
            spot={spot}
            card={i}
            className={cn(
              "cc-local-card absolute right-3 bottom-3 z-20 hidden w-[64%] max-w-[21rem]",
              i === 0 && "sm:block",
            )}
          />
        ))}
      </div>

      <div className="border-ink text-cool-sky-200 flex flex-wrap items-center gap-x-4 gap-y-1 border-t-2 px-4 py-2 text-[11px] font-bold">
        <span className="flex items-center gap-1.5">
          <span className="bg-ink/35 h-2 w-2 rounded-full" />
          Mapped
        </span>
        <span className="flex items-center gap-1.5">
          <span className="border-ink bg-rose-kiss-500 h-3 w-3 rounded-full border-2" />
          Already works with creators
        </span>
      </div>
    </div>
  );
}

export function LocalScan({ stats }: { stats?: LocalScanStats | null }) {
  return (
    <section
      aria-labelledby="local-heading"
      data-progress="pin"
      data-steps={SPOTS.length}
      className="cc-local relative mt-28 md:h-[300vh]"
    >
      <div className="grid gap-10 md:sticky md:top-24 md:h-[calc(100vh-7rem)] md:grid-cols-[1.1fr_1fr] md:items-stretch md:gap-12 md:py-2">
        <div className="order-2 flex flex-col gap-4 md:order-1 md:min-h-0">
          <CityMap />
          {/* On phones the first spot sits under the map instead. */}
          <SpotCard spot={SPOTS[0]!} className="sm:hidden" />
        </div>

        <div className="order-1 flex flex-col justify-center md:order-2">
          <h2
            id="local-heading"
            className="text-ink text-3xl leading-[1.05] font-black tracking-tight sm:text-5xl md:text-[2.6rem] lg:text-5xl"
          >
            Local Brands That Already Work with Creators
          </h2>
          <p className="text-cool-sky-200 mt-4 text-lg leading-relaxed">
            No mutual knows the brand? We research the cafés and restaurants
            near you and show you the ones already paying or gifting creators
            for videos.
          </p>

          <ol className="mt-7 flex flex-col gap-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3.5">
                <span
                  className={cn(
                    "border-ink text-ink shadow-brutal-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-black",
                    step.tone,
                  )}
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-ink text-lg leading-tight font-black">
                    {step.title}
                  </h3>
                  <p className="text-cool-sky-200 mt-0.5 text-sm leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {stats && stats.mapped > 0 ? (
            <dl className="border-ink mt-6 flex flex-wrap items-end gap-x-8 gap-y-3 border-t-2 pt-5">
              <div>
                <dt className="text-cool-sky-200 text-sm font-bold">
                  Food spots mapped
                </dt>
                <dd className="text-ink text-3xl font-black tabular-nums">
                  {stats.mapped.toLocaleString("en-US")}
                </dd>
              </div>
              <div>
                <dt className="text-cool-sky-200 text-sm font-bold">
                  Already work with creators
                </dt>
                <dd className="text-ink text-3xl font-black tabular-nums">
                  {stats.ready.toLocaleString("en-US")}
                </dd>
              </div>
              {stats.cities.length ? (
                <p className="text-cool-sky-200 w-full text-sm">
                  In {stats.cities.join(" and ")} so far, with more cities on
                  the way.
                </p>
              ) : null}
            </dl>
          ) : null}
        </div>
      </div>
    </section>
  );
}
