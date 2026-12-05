"use client";

import {
  MadeWith,
  compact,
  handleOf,
  metricsFor,
  profileLink,
  readableOn,
  sectionItems,
  splitItems,
  toVideo,
  type PortfolioItemView,
  type TemplateProps,
} from "./shared";

type Colors = {
  bg: string;
  ink: string;
  accent: string;
  surface: string;
  muted: string;
  accent2: string;
  accentSoft: string;
  border: string;
};

const PHONE_BODY = "#0e0e12";
const PHONE_RIM = "#3a3a42";
const PLAY_NAVY = "#0f2340";

const SCRIM = "linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.4))";

/** One card radius, one pill radius, one hard shadow. */
const CARD = "rounded-[16px] border-2";
const hardShadow = (colors: Colors) => `4px 4px 0 ${colors.ink}`;

function videoMeta(item: PortfolioItemView): string {
  return [
    item.likes != null ? `${compact(item.likes)} likes` : null,
    item.shares != null ? `${compact(item.shares)} shares` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
    >
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  );
}

/** iPhone-style video tile. */
function PhoneTile({
  item,
  handle,
  colors,
  onPlay,
  large = false,
}: {
  item: PortfolioItemView;
  handle: string | undefined;
  colors: Colors;
  onPlay: TemplateProps["onPlay"];
  large?: boolean;
}) {
  const meta = videoMeta(item);
  return (
    <figure className="flex flex-col">
      <button
        type="button"
        onClick={() => onPlay(toVideo(item, handle))}
        aria-label={item.title ? `Play ${item.title}` : "Play video"}
        className="group block w-full rounded-[44px] focus-visible:outline-3 focus-visible:outline-offset-4"
        style={{ outlineColor: colors.ink }}
      >
        <div
          className={`relative mx-auto w-full ${
            large ? "max-w-[300px] rounded-[52px]" : "max-w-[282px] rounded-[44px]"
          } border-[1.5px] p-2 transition-transform duration-100 group-hover:-translate-y-0.5`}
          style={{
            backgroundColor: PHONE_BODY,
            borderColor: PHONE_RIM,
            boxShadow: hardShadow(colors),
          }}
        >
          <div
            className={`relative w-full overflow-hidden ${
              large ? "aspect-[300/640] rounded-[42px]" : "aspect-[266/556] rounded-[36px]"
            }`}
            style={{ backgroundColor: item.thumbnailUrl ? PHONE_BODY : colors.accentSoft }}
          >
            {item.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.thumbnailUrl}
                alt={item.title ?? "Video thumbnail"}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            ) : null}
            {item.thumbnailUrl ? (
              <span className="absolute inset-0" style={{ background: SCRIM }} />
            ) : null}
            {/* dynamic island */}
            <span
              className={`absolute left-1/2 -translate-x-1/2 rounded-[11px] bg-black ${
                large ? "top-3 h-[26px] w-[90px]" : "top-2.5 h-[22px] w-[78px]"
              }`}
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span
                className={`grid place-items-center rounded-full bg-white transition group-hover:scale-105 ${
                  large ? "h-[76px] w-[76px]" : "h-[60px] w-[60px]"
                }`}
                style={{ color: PLAY_NAVY }}
              >
                <PlayIcon className={`${large ? "h-8 w-8" : "h-6 w-6"} ml-1`} />
              </span>
            </span>
            {item.views != null ? (
              <span
                className="absolute bottom-3.5 left-3.5 rounded-full px-3 py-1.5 text-xs font-bold"
                style={{ backgroundColor: colors.surface, color: colors.ink }}
              >
                {compact(item.views)} views
              </span>
            ) : null}
          </div>
        </div>
      </button>
      <figcaption className={`mx-auto mt-4 w-full ${large ? "max-w-[300px]" : "max-w-[282px]"}`}>
        <p className="text-base font-bold leading-tight" style={{ color: colors.ink }}>
          {item.title ?? (handle ? `@${handle}` : "Untitled")}
        </p>
        {item.description ? (
          <p
            className="mt-1.5 line-clamp-2 text-[13px] leading-[1.45]"
            style={{ color: colors.muted }}
          >
            {item.description}
          </p>
        ) : null}
        {meta ? (
          <p className="mt-2 text-[13px] font-medium" style={{ color: colors.ink }}>
            {meta}
          </p>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * Studio template: snow paper, ink-bordered cards with hard shadows,
 * phone-shaped video tiles, a full-bleed reach band and a contact block.
 */
export default function StudioTemplate({
  title,
  theme,
  creator,
  sections,
  items,
  onPlay,
  fontFamily,
  preview,
}: TemplateProps) {
  const c: Colors = {
    bg: theme.background ?? "#f9f9f9",
    ink: theme.foreground ?? "#082338",
    accent: theme.accent ?? "#5aa9e6",
    surface: theme.surface ?? "#ffffff",
    muted: theme.muted ?? "#114770",
    accent2: theme.accent2 ?? "#ffe45e",
    accentSoft: theme.accentSoft ?? "#deeefa",
    border: theme.border ?? theme.foreground ?? "#082338",
  };
  const onAccent = readableOn(c.accent);

  const rawHandle = handleOf(creator);
  const handle = rawHandle ? rawHandle.replace(/^@/, "") : undefined;
  const contactLink = profileLink(creator);
  const initial = (creator.name.trim().charAt(0) || "U").toUpperCase();
  const itemById = new Map(items.map((item) => [item.id, item]));

  const videoItems = items.filter((item) => item.type === "VIDEO");
  const featured = videoItems[0];
  let engagement: number | undefined;
  if (featured?.views && featured.likes != null) {
    engagement =
      Math.round(
        ((featured.likes + (featured.shares ?? 0)) / featured.views) * 1000,
      ) / 10;
  }

  const heroAbout = sections.find(
    (section) => section.type === "about" && section.body,
  );
  const rest = sections.filter((section) => section !== heroAbout);
  const workSection = rest.find((section) => section.type === "videos");
  const contactSection = rest.find((section) => section.type === "contact");

  const tags = [
    ...new Set(videoItems.flatMap((item) => item.tags)),
  ].slice(0, 4);

  const reachLine = [
    creator.avgViews != null ? `${compact(creator.avgViews)} avg views per video` : null,
    creator.followerCount ? `${compact(creator.followerCount)} followers` : null,
    creator.city ?? null,
  ]
    .filter(Boolean)
    .join(" · ");

  const container = "mx-auto w-full max-w-[1200px] px-6 @2xl:px-10";
  const sectionPad = "py-14 @2xl:py-20";
  const h2 = "text-3xl font-bold leading-snug @2xl:text-4xl";
  const navLink =
    "rounded-lg px-2 py-2 text-[15px] font-bold underline-offset-4 hover:underline";

  return (
    <div
      style={{ backgroundColor: c.bg, color: c.ink, fontFamily }}
      className="@container min-h-full"
    >
      {/* ── Nav ─────────────────────────────────────────────────────── */}
      <nav className={container}>
        <div className="flex items-center justify-between gap-4 py-6">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-9 w-9 place-items-center rounded-xl border-2 text-lg font-bold"
              style={{ backgroundColor: c.accent, borderColor: c.ink, color: onAccent }}
            >
              {initial}
            </span>
            <span className="text-lg font-bold @2xl:text-xl">
              {handle ? `@${handle}` : creator.name}
            </span>
          </div>
          {workSection || contactSection ? (
            <div className="flex items-center gap-2">
              {workSection ? (
                <a href={`#${workSection.id}`} className={navLink}>
                  Work
                </a>
              ) : null}
              {contactSection ? (
                <a href={`#${contactSection.id}`} className={navLink}>
                  Contact
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────── */}
      <header className={container}>
        <div className="grid items-center gap-10 pb-16 pt-6 @4xl:grid-cols-[1.4fr_1fr] @4xl:gap-[72px]">
          <div className="flex flex-col gap-6">
            <h1 className="text-4xl font-bold leading-[1.12] @2xl:text-5xl @4xl:text-[60px]">
              {title ?? creator.name}
            </h1>
            {heroAbout?.body ? (
              <p className="max-w-xl text-[19px] leading-[1.55]" style={{ color: c.muted }}>
                {heroAbout.body}
              </p>
            ) : null}
            {workSection ? (
              <a
                href={`#${workSection.id}`}
                className={`${CARD} w-fit px-6 py-3 text-[15px] font-bold transition-[transform,box-shadow] duration-100 hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none`}
                style={{
                  backgroundColor: c.accent,
                  borderColor: c.ink,
                  color: onAccent,
                  boxShadow: hardShadow(c),
                }}
              >
                See Videos
              </a>
            ) : null}
            {reachLine ? (
              <p className="text-sm font-medium" style={{ color: c.muted }}>
                {reachLine}
              </p>
            ) : null}
          </div>

          <div className="relative mx-auto flex w-full max-w-[440px] justify-center @4xl:justify-end">
            {featured ? (
              <PhoneTile
                item={featured}
                handle={rawHandle}
                colors={c}
                onPlay={onPlay}
                large
              />
            ) : (
              <div
                className="grid aspect-[300/640] w-full max-w-[300px] place-items-center rounded-[52px] border-[1.5px] p-2"
                style={{
                  backgroundColor: PHONE_BODY,
                  borderColor: PHONE_RIM,
                  boxShadow: hardShadow(c),
                }}
              >
                <span
                  className="h-full w-full rounded-[42px]"
                  style={{ backgroundColor: c.accentSoft }}
                />
              </div>
            )}
            {engagement != null ? (
              <div
                className={`${CARD} absolute left-0 top-16 w-[140px] p-3 @2xl:-left-2 @2xl:top-24 @2xl:w-[160px] @2xl:p-3.5`}
                style={{
                  backgroundColor: c.surface,
                  borderColor: c.ink,
                  boxShadow: hardShadow(c),
                }}
              >
                <p className="text-2xl font-bold">{engagement}%</p>
                <p className="text-[13px]" style={{ color: c.muted }}>
                  engagement on top video
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* ── Sections ────────────────────────────────────────────────── */}
      {rest.map((section) => {
        if (section.type === "videos") {
          const { videos, others } = splitItems(sectionItems(section, itemById));
          if (!videos.length && !others.length) return null;
          return (
            <section key={section.id} id={section.id} className={`${container} scroll-mt-4`}>
              <div className={sectionPad}>
                <h2 className={h2}>{section.title ?? "Selected work"}</h2>
                <div className="mt-8 grid grid-cols-2 gap-6 @2xl:gap-8 @4xl:grid-cols-4">
                  {videos.map((item) => (
                    <PhoneTile
                      key={item.id}
                      item={item}
                      handle={rawHandle}
                      colors={c}
                      onPlay={onPlay}
                    />
                  ))}
                </div>
                {others.length ? (
                  <div className="mt-8 flex flex-col">
                    {others.map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="border-t-2 py-4 text-[15px] font-bold underline-offset-4 hover:underline"
                        style={{ borderColor: c.border, color: c.ink }}
                      >
                        {item.title ?? item.url}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          );
        }

        if (section.type === "stats") {
          const metrics = metricsFor(section, creator);
          if (!metrics.length && !section.body && !preview) return null;
          return (
            <section
              key={section.id}
              style={{ backgroundColor: c.surface, borderColor: c.ink }}
              className="my-4 border-y-2"
            >
              <div className={container}>
                <div className={`flex flex-col gap-6 ${sectionPad}`}>
                  <h2 className={h2}>{section.title ?? "Reach"}</h2>
                  {metrics.length ? (
                    <div className="grid grid-cols-2 gap-6 @2xl:grid-cols-4">
                      {metrics.map((metric) => (
                        <div
                          key={metric.label}
                          className={`${CARD} p-6`}
                          style={{
                            backgroundColor: c.bg,
                            borderColor: c.ink,
                            boxShadow: hardShadow(c),
                          }}
                        >
                          <p className="text-4xl font-bold break-words tabular-nums">
                            {metric.value}
                          </p>
                          <p className="mt-1 text-sm" style={{ color: c.muted }}>
                            {metric.label}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {section.body ? (
                    <p className="max-w-2xl text-[15px] leading-relaxed" style={{ color: c.muted }}>
                      {section.body}
                    </p>
                  ) : null}
                  {tags.length ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-medium" style={{ color: c.muted }}>
                        Best formats:
                      </span>
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border-2 px-3.5 py-1.5 text-[13px] font-bold"
                          style={{
                            backgroundColor: c.accentSoft,
                            borderColor: c.ink,
                            color: c.ink,
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </section>
          );
        }

        // Performance/charts are hidden for now.
        if (section.type === "charts") return null;

        if (section.type === "brands") {
          const brands = (section.body ?? "")
            .split(/[,\n]/)
            .map((brand) => brand.trim())
            .filter(Boolean);
          if (!brands.length && !preview) return null;
          return (
            <section key={section.id} className={container}>
              <div className={`flex flex-col gap-6 ${sectionPad}`}>
                <h2 className={h2}>{section.title ?? "Brands I've worked with"}</h2>
                <div className="flex flex-wrap items-center gap-4">
                  {brands.map((brand) => (
                    <span
                      key={brand}
                      className={`${CARD} px-6 py-4 text-xl font-bold`}
                      style={{
                        backgroundColor: c.surface,
                        borderColor: c.ink,
                        boxShadow: hardShadow(c),
                      }}
                    >
                      {brand}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          );
        }

        if (section.type === "testimonials") {
          const quotes = (section.body ?? "")
            .split(/\n{2,}/)
            .map((line) => line.trim())
            .filter(Boolean);
          if (!quotes.length && !preview) return null;
          return (
            <section key={section.id} className={container}>
              <div className={`flex flex-col gap-6 ${sectionPad}`}>
                <h2 className={h2}>{section.title ?? "Testimonials"}</h2>
                <div className="grid gap-6 @2xl:grid-cols-2">
                  {quotes.map((quote, index) => {
                    const lines = quote.split("\n");
                    const last = lines.at(-1)?.trim() ?? "";
                    const hasAttribution =
                      lines.length > 1 && /^[-–—]\s*/.test(last);
                    const text = hasAttribution
                      ? lines.slice(0, -1).join("\n")
                      : quote;
                    return (
                      <blockquote
                        key={index}
                        className={`${CARD} p-7`}
                        style={{
                          backgroundColor: c.surface,
                          borderColor: c.ink,
                          boxShadow: hardShadow(c),
                        }}
                      >
                        <p className="whitespace-pre-line text-[17px] leading-relaxed">
                          {text}
                        </p>
                        {hasAttribution ? (
                          <footer className="mt-4 text-[15px] font-bold">
                            {last.replace(/^[-–—]\s*/, "")}
                          </footer>
                        ) : null}
                      </blockquote>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        }

        if (section.type === "contact") {
          return (
            <section key={section.id} id={section.id} className={`${container} scroll-mt-4`}>
              <div className={sectionPad}>
                <div
                  className={`${CARD} px-6 py-10 @2xl:px-16 @2xl:py-12`}
                  style={{
                    backgroundColor: c.accent,
                    borderColor: c.ink,
                    color: onAccent,
                    boxShadow: `6px 6px 0 ${c.ink}`,
                  }}
                >
                  <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-center @2xl:justify-between">
                    <div className="flex max-w-2xl flex-col gap-3">
                      <h2 className="text-3xl font-bold leading-[1.15] @2xl:text-[42px]">
                        {section.title ?? "Work with me"}
                      </h2>
                      {section.body ? (
                        <p className="whitespace-pre-line text-[17px] font-medium">
                          {section.body}
                        </p>
                      ) : null}
                    </div>
                    {contactLink ? (
                      <a
                        href={contactLink.href}
                        target="_blank"
                        rel="noreferrer"
                        className={`${CARD} w-fit shrink-0 px-6 py-3 text-[15px] font-bold transition-[transform,box-shadow] duration-100 hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none`}
                        style={{
                          backgroundColor: c.surface,
                          borderColor: c.ink,
                          color: c.ink,
                          boxShadow: hardShadow(c),
                        }}
                      >
                        {contactLink.label}
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          );
        }

        // about (additional) / custom / anything else
        if (!section.body && !preview) return null;
        return (
          <section key={section.id} className={container}>
            <div className={`flex flex-col gap-4 ${sectionPad}`}>
              {section.title ? <h2 className={h2}>{section.title}</h2> : null}
              <p
                className="max-w-3xl whitespace-pre-line text-[15px] leading-relaxed"
                style={{ color: c.muted }}
              >
                {section.body}
              </p>
            </div>
          </section>
        );
      })}

      {/* ── Footer ──────────────────────────────────────────────────── */}
      <footer className={container}>
        <div
          className="flex flex-col gap-4 border-t-2 py-8 text-[13px] @2xl:flex-row @2xl:items-center @2xl:justify-between"
          style={{ borderColor: c.ink, color: c.muted }}
        >
          <span>
            © {new Date().getFullYear()} {creator.name}
            {contactLink ? ` · ${contactLink.handle}` : ""}
          </span>
          <MadeWith />
        </div>
      </footer>
    </div>
  );
}
