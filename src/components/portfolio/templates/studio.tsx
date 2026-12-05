"use client";

import {
  MadeWith,
  compact,
  handleOf,
  metricsFor,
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

const GRADIENTS = [
  "linear-gradient(135deg, var(--c-accent), var(--c-accent2))",
  "linear-gradient(225deg, var(--c-accent2), var(--c-accent))",
  "linear-gradient(180deg, var(--c-accent), var(--c-accent2))",
  "linear-gradient(45deg, var(--c-accent2), var(--c-accent))",
];

const SCRIM = "linear-gradient(180deg, transparent 45%, rgba(0,0,0,0.45))";

function Eyebrow({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <p
      className="text-[13px] font-bold uppercase tracking-[0.12em]"
      style={{ color }}
    >
      {children}
    </p>
  );
}

/** iPhone-style video tile — the signature component from the Figma file. */
function PhoneTile({
  item,
  handle,
  colors,
  index,
  onPlay,
  large = false,
}: {
  item: PortfolioItemView;
  handle: string | undefined;
  colors: Colors;
  index: number;
  onPlay: TemplateProps["onPlay"];
  large?: boolean;
}) {
  const gradient = GRADIENTS[index % GRADIENTS.length];
  return (
    <figure className="flex flex-col">
      <button
        type="button"
        onClick={() => onPlay(toVideo(item, handle))}
        aria-label={item.title ?? "Play video"}
        className="group block w-full"
        style={
          {
            "--c-accent": colors.accent,
            "--c-accent2": colors.accent2,
          } as React.CSSProperties
        }
      >
        <div
          className={`relative mx-auto w-full ${
            large ? "max-w-[300px] rounded-[52px]" : "max-w-[282px] rounded-[44px]"
          } border-[1.5px] p-2`}
          style={{
            backgroundColor: PHONE_BODY,
            borderColor: PHONE_RIM,
            boxShadow: "0 14px 36px rgba(26,20,51,0.10)",
          }}
        >
          <div
            className={`relative w-full overflow-hidden ${
              large ? "aspect-[300/640] rounded-[42px]" : "aspect-[266/556] rounded-[36px]"
            }`}
            style={{ background: item.thumbnailUrl ? PHONE_BODY : gradient }}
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
            <span className="absolute inset-0" style={{ background: SCRIM }} />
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
              >
                <span
                  className="ml-1 border-y-transparent"
                  style={{
                    borderTopWidth: large ? 16 : 13,
                    borderBottomWidth: large ? 16 : 13,
                    borderLeftWidth: large ? 24 : 19,
                    borderLeftColor: PLAY_NAVY,
                    borderStyle: "solid",
                  }}
                />
              </span>
            </span>
            <span
              className="absolute bottom-3.5 left-3.5 rounded-full px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: colors.surface, color: colors.ink }}
            >
              ▶ {compact(item.views ?? 0)} views
            </span>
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
        <div className="mt-2 flex items-center gap-4 text-[13px] font-medium">
          <span style={{ color: colors.ink }}>♥ {compact(item.likes ?? 0)}</span>
          <span style={{ color: colors.ink }}>↗ {compact(item.shares ?? 0)}</span>
        </div>
      </figcaption>
    </figure>
  );
}

/**
 * Faithful recreation of the user's Figma Portfolio Builder page:
 * tinted paper, surface cards with 1.5px borders, phone-shaped video tiles,
 * a full-bleed Numbers band and an accent CTA band.
 */
export default function StudioTemplate({
  title,
  theme,
  creator,
  sections,
  items,
  onPlay,
  fontFamily,
}: TemplateProps) {
  const c: Colors = {
    bg: theme.background ?? "#f5f1ff",
    ink: theme.foreground ?? "#1b1530",
    accent: theme.accent ?? "#7c5cfc",
    surface: theme.surface ?? "#ffffff",
    muted: theme.muted ?? "#6b6585",
    accent2: theme.accent2 ?? "#ff8a5b",
    accentSoft: theme.accentSoft ?? "#ece6ff",
    border: theme.border ?? "#e4ddf7",
  };

  const rawHandle = handleOf(creator);
  const handle = rawHandle ? rawHandle.replace(/^@/, "") : undefined;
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

  const tags = [
    ...new Set(videoItems.flatMap((item) => item.tags)),
  ].slice(0, 4);

  const container = "mx-auto w-full max-w-[1200px] px-6 @2xl:px-10";
  const sectionPad = "py-14 @2xl:py-20";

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
              className="grid h-9 w-9 place-items-center rounded-xl text-lg font-bold text-white"
              style={{ backgroundColor: c.accent }}
            >
              {initial}
            </span>
            <span className="text-lg font-bold @2xl:text-xl">
              {handle ? `@${handle}` : creator.name}
            </span>
          </div>
          <div className="flex items-center gap-6">
            <span className="hidden text-[15px] font-medium @2xl:inline" style={{ color: c.muted }}>
              Work · Numbers · Contact
            </span>
            <span
              className="rounded-full px-4 py-2 text-sm font-medium text-white @2xl:px-6 @2xl:py-3 @2xl:text-[15px]"
              style={{ backgroundColor: c.accent }}
            >
              Work with me
            </span>
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────── */}
      <header className={container}>
        <div className="grid items-center gap-10 pb-16 pt-6 @4xl:grid-cols-[1.4fr_1fr] @4xl:gap-[72px]">
          <div className="flex flex-col gap-6">
            <span
              className="w-fit rounded-full px-3.5 py-2 text-[13px] font-medium"
              style={{ backgroundColor: c.accentSoft, color: c.accent }}
            >
              Creator Portfolio
            </span>
            <h1 className="text-4xl font-bold leading-[1.12] @2xl:text-5xl @4xl:text-[60px]">
              {title ?? creator.name}
            </h1>
            {heroAbout?.body ? (
              <p className="max-w-xl text-[19px] leading-[1.55]" style={{ color: c.muted }}>
                {heroAbout.body}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <span
                className="rounded-full px-6 py-3 text-[15px] font-medium text-white"
                style={{ backgroundColor: c.accent }}
              >
                Book a shoot
              </span>
              <span
                className="rounded-full border-[1.5px] px-6 py-3 text-[15px] font-medium"
                style={{ backgroundColor: c.surface, borderColor: c.border, color: c.ink }}
              >
                See my work
              </span>
            </div>
            <p className="text-sm font-medium" style={{ color: c.muted }}>
              {compact(creator.avgViews)} avg. views per video
              {creator.followerCount
                ? ` · ${compact(creator.followerCount)} followers`
                : ""}
            </p>
          </div>

          <div className="relative mx-auto flex w-full max-w-[440px] justify-center @4xl:justify-end">
            {featured ? (
              <PhoneTile
                item={featured}
                handle={rawHandle}
                colors={c}
                index={0}
                onPlay={onPlay}
                large
              />
            ) : (
              <div
                className="grid aspect-[300/640] w-full max-w-[300px] place-items-center rounded-[52px] border-[1.5px] p-2"
                style={{
                  backgroundColor: PHONE_BODY,
                  borderColor: PHONE_RIM,
                  boxShadow: "0 14px 36px rgba(26,20,51,0.10)",
                }}
              >
                <span
                  className="h-full w-full rounded-[42px]"
                  style={{
                    background: GRADIENTS[0]
                      .replace("var(--c-accent)", c.accent)
                      .replace("var(--c-accent2)", c.accent2),
                  }}
                />
              </div>
            )}
            {engagement != null ? (
              <div
                className="absolute left-0 top-16 w-[130px] rounded-[20px] border-[1.5px] p-3 @2xl:-left-2 @2xl:top-24 @2xl:w-[155px] @2xl:p-3.5"
                style={{
                  backgroundColor: c.surface,
                  borderColor: c.border,
                  boxShadow: "0 14px 36px rgba(26,20,51,0.10)",
                }}
              >
                <p className="text-2xl font-bold" style={{ color: c.accent }}>
                  {engagement}%
                </p>
                <p className="text-[13px]" style={{ color: c.muted }}>
                  engagement rate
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
            <section key={section.id} className={container}>
              <div className={sectionPad}>
                <Eyebrow color={c.accent}>{section.title ?? "Selected work"}</Eyebrow>
                <h2 className="mt-2.5 text-3xl font-bold leading-snug @2xl:text-4xl">
                  Clips that fit your brand
                </h2>
                <div className="mt-8 grid grid-cols-2 gap-6 @2xl:gap-8 @4xl:grid-cols-4">
                  {videos.map((item, index) => (
                    <PhoneTile
                      key={item.id}
                      item={item}
                      handle={rawHandle}
                      colors={c}
                      index={index + 1}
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
                        className="border-t py-4 text-[15px] font-medium"
                        style={{ borderColor: c.border, color: c.ink }}
                      >
                        {item.title ?? item.url} ↗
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
          return (
            <section
              key={section.id}
              style={{ backgroundColor: c.surface }}
              className="my-4"
            >
              <div className={container}>
                <div className={`flex flex-col gap-6 ${sectionPad}`}>
                  <div>
                    <Eyebrow color={c.accent}>
                      {section.title ?? "The numbers so far"}
                    </Eyebrow>
                    <h2 className="mt-2.5 text-3xl font-bold leading-snug @2xl:text-4xl">
                      Real reach, with a local audience.
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-6 @2xl:grid-cols-4">
                    {metrics.map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-[22px] border-[1.5px] p-6"
                        style={{ backgroundColor: c.surface, borderColor: c.border }}
                      >
                        <p className="text-4xl font-bold break-words">{metric.value}</p>
                        <p className="mt-1 text-sm" style={{ color: c.muted }}>
                          {metric.label}
                        </p>
                      </div>
                    ))}
                  </div>
                  {tags.length ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-medium" style={{ color: c.muted }}>
                        Best formats:
                      </span>
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full px-3.5 py-2 text-[13px] font-medium"
                          style={{ backgroundColor: c.accentSoft, color: c.accent }}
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
          return (
            <section key={section.id} className={container}>
              <div className={`flex flex-col gap-6 ${sectionPad}`}>
                <Eyebrow color={c.accent}>
                  {section.title ?? "Brands I've worked with"}
                </Eyebrow>
                <div className="flex flex-wrap items-center gap-4">
                  {brands.map((brand) => (
                    <span
                      key={brand}
                      className="rounded-[20px] border-[1.5px] px-6 py-4 text-xl font-bold"
                      style={{ backgroundColor: c.surface, borderColor: c.border }}
                    >
                      {brand}
                    </span>
                  ))}
                  <span
                    className="rounded-[20px] border-[1.5px] border-dashed px-6 py-4 text-xl font-bold"
                    style={{ borderColor: c.accent, color: c.accent }}
                  >
                    Your brand next?
                  </span>
                </div>
              </div>
            </section>
          );
        }

        if (section.type === "testimonials") {
          const ideas = (section.body ?? "")
            .split(/\n{2,}/)
            .map((line) => line.trim())
            .filter(Boolean);
          return (
            <section key={section.id} className={container}>
              <div className={`flex flex-col gap-6 ${sectionPad}`}>
                <Eyebrow color={c.accent}>{section.title ?? "Ideas"}</Eyebrow>
                <div className="grid gap-6 @2xl:grid-cols-2">
                  {(ideas.length ? ideas : [section.title ?? "Notes"]).map(
                    (idea, index) => (
                      <div
                        key={index}
                        className="flex gap-5 rounded-[24px] border-[1.5px] p-7"
                        style={{ backgroundColor: c.surface, borderColor: c.border }}
                      >
                        <span
                          className="grid h-12 w-12 shrink-0 place-items-center rounded-[16px] text-xl font-bold"
                          style={{ backgroundColor: c.accentSoft, color: c.accent }}
                        >
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <p className="text-[15px] leading-normal" style={{ color: c.muted }}>
                          {idea}
                        </p>
                      </div>
                    ),
                  )}
                </div>
              </div>
            </section>
          );
        }

        if (section.type === "contact") {
          return (
            <section key={section.id} className={container}>
              <div className={sectionPad}>
                <div
                  className="relative overflow-hidden rounded-[36px] px-6 py-10 @2xl:px-16 @2xl:py-12"
                  style={{ backgroundColor: c.accent }}
                >
                  <span
                    className="absolute -right-16 -top-32 h-80 w-80 rounded-full"
                    style={{ backgroundColor: c.accent2, opacity: 0.5 }}
                  />
                  <span
                    className="absolute -bottom-24 right-32 h-44 w-44 rounded-full"
                    style={{ backgroundColor: c.accent2, opacity: 0.35 }}
                  />
                  <div className="relative flex flex-col gap-6 @2xl:flex-row @2xl:items-center @2xl:justify-between">
                    <h2 className="max-w-2xl text-3xl font-bold leading-[1.15] text-white @2xl:text-[42px]">
                      {section.title ?? "Let's make something people save."}
                    </h2>
                    <div className="flex flex-col items-start gap-3 @2xl:items-end">
                      <span
                        className="rounded-full border-[1.5px] px-6 py-3 text-[15px] font-medium"
                        style={{ backgroundColor: c.surface, borderColor: c.border, color: c.ink }}
                      >
                        Book a shoot
                      </span>
                      {section.body ? (
                        <span className="text-[15px] font-medium text-white">
                          {section.body}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        }

        // about (additional) / custom / anything else
        return (
          <section key={section.id} className={container}>
            <div className={`flex flex-col gap-4 ${sectionPad}`}>
              <Eyebrow color={c.accent}>{section.title ?? section.type}</Eyebrow>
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
          className="flex flex-col gap-4 border-t py-8 text-[13px] @2xl:flex-row @2xl:items-center @2xl:justify-between"
          style={{ borderColor: c.border, color: c.muted }}
        >
          <span>
            © {new Date().getFullYear()} {creator.name}
          </span>
          <MadeWith />
        </div>
      </footer>
    </div>
  );
}
