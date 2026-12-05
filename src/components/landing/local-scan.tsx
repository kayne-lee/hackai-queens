import { cn } from "~/lib/utils";

/**
 * "Local brands that already work with creators": the second way in, for
 * creators with no mutual connection to a brand. Left, a stylized city map:
 * every food spot we mapped is a small dot, and the few that already post
 * with creators are highlighted, with one spot opened up the way the app
 * shows it (creator videos found, paid-partnership evidence, a contact and a
 * drafted pitch). Right, the three research steps and live counts from the
 * database. The map is decorative; the steps say the same thing in text.
 * Static on purpose (no scroll motion), so it reads the same everywhere.
 */

/** Mapped spots as [left %, top %]. Deterministic so SSR matches. */
const SPOTS: [number, number][] = [
  [8, 14], [17, 22], [26, 11], [34, 27], [43, 16], [52, 24], [61, 12],
  [70, 21], [79, 15], [88, 26], [12, 38], [22, 46], [31, 36], [40, 47],
  [49, 39], [58, 50], [67, 41], [76, 48], [85, 39], [93, 45], [9, 60],
  [19, 67], [28, 58], [37, 66], [46, 61], [55, 69], [64, 59], [73, 66],
  [82, 60], [91, 68], [15, 30], [47, 31], [72, 32], [24, 54], [60, 35],
  [86, 53], [38, 20], [66, 27], [5, 48], [95, 30],
];

/** Spots that already work with creators (left %, top %). */
const HOT: { at: [number, number]; open?: boolean }[] = [
  { at: [33, 42], open: true },
  { at: [63, 18] },
  { at: [20, 18] },
  { at: [88, 22] },
  { at: [12, 70] },
];

/** Creator videos found for the opened spot: other creators, not the user. */
const FOUND_VIDEOS = [
  { handle: "@kai.eats", views: "18K", tone: "from-royal-gold-500 to-rose-kiss-500", icon: "cup" },
  { handle: "@dee.bakes", views: "6.2K", tone: "from-sky-blue-500 to-cool-sky-500", icon: "cake" },
  { handle: "@jules.k", views: "41K", tone: "from-rose-kiss-500 to-royal-gold-500", icon: "cup" },
] as const;

const FOOD_ICON = {
  cup: (
    <path d="M5 9h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9Zm11 1h1.5a2.5 2.5 0 0 1 0 5H16M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3" />
  ),
  cake: (
    <path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7Zm0-4c2 1.5 4 1.5 5.5 0s3.5-1.5 5 0 3.5 1.5 5.5 0M12 11V7m0-3v1" />
  ),
};

const STEPS = [
  {
    title: "We Map Every Spot",
    body: "Every café, dessert spot and restaurant in your city, from public map data. Chains are left out.",
    tone: "bg-cool-sky-500",
  },
  {
    title: "We Check Who Already Posts",
    body: "We read their Instagram collabs and the TikToks that name them, and keep only the ones real creators made, including paid partnerships.",
    tone: "bg-royal-gold-500",
  },
  {
    title: "You Get a Way In",
    body: "Each spot comes with the creator videos we found, an email or phone number, and a pitch drafted from your own videos. You send it yourself.",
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

function formatCount(n: number) {
  return n.toLocaleString("en-US");
}

/** One spot, opened up the way the local brands tab shows it. */
function SpotCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-chunky border-ink bg-bright-snow shadow-brutal border-2 p-3.5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink text-base leading-tight font-black">
            Luna Café
          </p>
          <p className="text-cool-sky-200 text-xs font-bold">
            Café on Princess Street
          </p>
        </div>
        <span className="border-ink bg-rose-kiss-500 text-ink shrink-0 rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black">
          Works with creators
        </span>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        {FOUND_VIDEOS.map((video) => (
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
              {FOOD_ICON[video.icon]}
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
          <Dot className="bg-royal-gold-500" />4 creators posted · 1 paid
          partnership
        </li>
        <li className="flex items-center gap-1.5">
          <Dot className="bg-cool-sky-500" />
          Email found on their website
        </li>
        <li className="flex items-center gap-1.5">
          <Dot className="bg-rose-kiss-500" />
          Pitch drafted from your videos
        </li>
      </ul>
    </div>
  );
}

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

function CityMap() {
  return (
    <div
      aria-hidden
      className="rounded-chunky border-ink bg-bright-snow shadow-brutal relative overflow-hidden border-2"
    >
      <div className="border-ink flex items-center justify-between gap-3 border-b-2 px-4 py-2.5">
        <p className="text-ink text-sm font-black">Kingston, ON</p>
        <div className="flex gap-1.5">
          {["Cafés", "Desserts", "Restaurants"].map((label, i) => (
            <span
              key={label}
              className={cn(
                "border-ink rounded-md border-2 px-1.5 py-0.5 text-[10px] font-black",
                i === 0 ? "bg-royal-gold-500" : "bg-bright-snow",
              )}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="bg-cool-sky-900 relative aspect-[4/3]">
        {/* Streets */}
        {[18, 41, 64].map((top) => (
          <span
            key={`h${top}`}
            className="bg-bright-snow absolute inset-x-0 h-2"
            style={{ top: `${top}%` }}
          />
        ))}
        {[14, 36, 58, 81].map((left) => (
          <span
            key={`v${left}`}
            className="bg-bright-snow absolute inset-y-0 w-2"
            style={{ left: `${left}%` }}
          />
        ))}
        {/* Waterfront */}
        <span className="bg-sky-blue-500 border-ink absolute inset-x-0 bottom-0 h-[16%] border-t-2" />

        {/* Every mapped spot */}
        {SPOTS.map(([left, top]) => (
          <span
            key={`${left}-${top}`}
            className="bg-ink/35 absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${left}%`, top: `${top * 0.8}%` }}
          />
        ))}

        {/* Spots that already work with creators */}
        {HOT.map(({ at: [left, top], open }) => (
          <span
            key={`${left}-${top}`}
            className={cn(
              "border-ink bg-rose-kiss-500 absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2",
              open ? "shadow-brutal-sm z-10 h-6 w-6" : "h-4 w-4",
            )}
            style={{ left: `${left}%`, top: `${top}%` }}
          />
        ))}

        {/* The opened spot, tied to its pin on wider screens */}
        <span
          className="bg-ink absolute z-[5] hidden h-0.5 sm:block"
          style={{ left: "33%", width: "8%", top: "42%" }}
        />
        <SpotCard className="absolute top-[30%] left-[41%] z-20 hidden w-[54%] sm:block" />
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
    <div className="mt-12 grid items-center gap-12 md:grid-cols-[1.15fr_1fr] md:gap-12">
      <div className="flex flex-col gap-4">
        <CityMap />
        {/* On phones the opened spot sits under the map instead. */}
        <SpotCard className="sm:hidden" />
      </div>

      <div>
        <ol className="flex flex-col gap-6">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span
                className={cn(
                  "border-ink text-ink shadow-brutal-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-black",
                  step.tone,
                )}
              >
                {i + 1}
              </span>
              <div>
                <h3 className="text-ink text-xl font-black">{step.title}</h3>
                <p className="text-cool-sky-200 mt-1 leading-relaxed">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {stats && stats.mapped > 0 ? (
          <dl className="border-ink mt-8 grid grid-cols-2 gap-4 border-t-2 pt-6">
            <div>
              <dt className="text-cool-sky-200 text-sm font-bold">
                Food spots mapped
              </dt>
              <dd className="text-ink text-3xl font-black tabular-nums">
                {formatCount(stats.mapped)}
              </dd>
            </div>
            <div>
              <dt className="text-cool-sky-200 text-sm font-bold">
                Already work with creators
              </dt>
              <dd className="text-ink text-3xl font-black tabular-nums">
                {formatCount(stats.ready)}
              </dd>
            </div>
            {stats.cities.length ? (
              <p className="text-cool-sky-200 col-span-2 text-sm">
                In {stats.cities.join(" and ")} so far, with more cities on
                the way.
              </p>
            ) : null}
          </dl>
        ) : null}
      </div>
    </div>
  );
}
