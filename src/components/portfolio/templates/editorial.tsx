"use client";

import { UgcVideoTile } from "~/components/creator/ugc-video";
import type { PortfolioSection } from "~/lib/json";

import type { PortfolioItemView, TemplateProps } from "./shared";
import {
  compact,
  handleOf,
  metricsFor,
  sectionItems,
  splitItems,
  toVideo,
  MadeWith,
} from "./shared";

/**
 * Editorial / magazine template.
 *
 * The whole page is set like a well-printed spread: one serif display face for
 * masthead + numerals, hairline rules instead of borders, tracked uppercase
 * kickers, a 3/9 asymmetric column rhythm and captions sitting under the media.
 * Everything else (tiles, charts) is shared so the data stays truthful.
 */
const DISPLAY = 'ui-serif, Georgia, "Times New Roman", serif';

const LABELS: Record<PortfolioSection["type"], string> = {
  about: "About",
  videos: "Selected work",
  stats: "By the numbers",
  charts: "Performance",
  brands: "Brands",
  testimonials: "Kind words",
  contact: "Contact",
  custom: "Notes",
};

const FALLBACK_ID = "__editorial_fallback__";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A hairline. Uses an empty span so it works with any theme color. */
function Rule({
  color,
  strength = 0.2,
  className = "",
}: {
  color: string;
  strength?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`block h-px w-full ${className}`}
      style={{ backgroundColor: color, opacity: strength }}
    />
  );
}

function SectionLabel({
  index,
  title,
  accent,
}: {
  index: number;
  title: string;
  accent: string;
}) {
  return (
    <p className="text-[10px] font-semibold uppercase leading-none tracking-[0.32em]">
      <span style={{ color: accent }}>{pad(index)}</span>
      <span className="ml-2 opacity-55">— {title}</span>
    </p>
  );
}

/** First non-empty line of the first `about` section, used as the standfirst. */
function introFrom(sections: PortfolioSection[]): string | undefined {
  const about = sections.find((section) => section.type === "about" && section.body?.trim());
  return about?.body
    ?.split("\n")
    .map((line) => line.trim())
    .find(Boolean);
}

function videoMeta(item: PortfolioItemView): string | undefined {
  const parts = [
    item.views != null ? `${compact(item.views)} views` : null,
    item.likes != null ? `${compact(item.likes)} likes` : null,
    item.shares != null ? `${compact(item.shares)} shares` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : undefined;
}

/** Section kicker: an explicit title if set, else the type's default label. */
function labelFor(section: PortfolioSection): string {
  const trimmed = section.title?.trim();
  if (trimmed) return trimmed;
  return LABELS[section.type];
}

export default function EditorialTemplate(props: TemplateProps) {
  const { creator, theme, sections, items, fontFamily } = props;

  const background = theme.background ?? "#f7f5ef";
  const foreground = theme.foreground ?? "#171614";
  const accent = theme.accent ?? "#b23a2a";

  const rawHandle = handleOf(creator);
  const handle = rawHandle ? `@${rawHandle.replace(/^@/, "")}` : undefined;
  const intro = introFrom(sections);
  const itemById = new Map(items.map((item) => [item.id, item]));

  const metaLine = [creator.name, creator.city, handle].filter(Boolean).join("  ·  ");

  const visibleSections: PortfolioSection[] = (
    sections.length
      ? sections
      : items.some((item) => item.type === "VIDEO")
        ? [{ id: FALLBACK_ID, type: "videos" as const, title: "Selected work" }]
        : []
  ).filter((section) => section.type !== "charts");

  const firstAboutIndex = sections.findIndex((section) => section.type === "about");

  return (
    <div
      className="@container min-h-full"
      style={{ backgroundColor: background, color: foreground, fontFamily }}
    >
      <div className="mx-auto max-w-4xl px-6 py-16 @2xl:px-10 @2xl:py-24">
        {/* ── Masthead ─────────────────────────────────────────────── */}
        <header>
          <Rule color={foreground} strength={0.4} />
          <div className="mt-3 flex items-baseline justify-between gap-4 text-[10px] uppercase tracking-[0.34em] opacity-55">
            <span>Creator Portfolio</span>
            <span>
              {creator.totalVideos ? `${creator.totalVideos} works` : "Selected work"}
            </span>
          </div>

          <span
            aria-hidden
            className="mt-10 block h-px w-16"
            style={{ backgroundColor: accent }}
          />

          <h1
            className="mt-7 text-[2.75rem] font-semibold leading-[0.92] tracking-[-0.035em] @2xl:text-7xl"
            style={{ fontFamily: DISPLAY }}
          >
            {props.title ?? creator.name}
          </h1>

          {metaLine ? (
            <p className="mt-7 text-[10px] uppercase tracking-[0.3em] opacity-60">{metaLine}</p>
          ) : null}

          {intro ? (
            <p
              className="mt-8 max-w-xl text-lg italic leading-relaxed opacity-75 @2xl:text-xl"
              style={{ fontFamily: DISPLAY }}
            >
              {intro}
            </p>
          ) : null}
        </header>

        {/* ── Spread ───────────────────────────────────────────────── */}
        <div className="mt-20 flex flex-col gap-16 @2xl:mt-24 @2xl:gap-20">
          {visibleSections.map((section, index) => {
            const label = labelFor(section);
            const list =
              section.id === FALLBACK_ID ? items : sectionItems(section, itemById);
            const { videos, others } = splitItems(list);
            const metrics = section.type === "stats" ? metricsFor(section, creator) : [];

            return (
              <section key={section.id}>
                <Rule color={foreground} strength={0.28} />
                <div className="grid gap-5 pt-6 @3xl:grid-cols-12 @3xl:gap-10">
                  {/* Kicker rail — narrow, quiet, always on the left. */}
                  <div className="md:col-span-3">
                    <SectionLabel index={index + 1} title={label} accent={accent} />
                  </div>

                  {/* Body column — asymmetric, generous. */}
                  <div className="md:col-span-9">
                    {section.type === "videos" ? (
                      <div className="flex flex-col gap-10">
                        {videos.length ? (
                          <div className="grid grid-cols-2 gap-x-6 gap-y-12 @2xl:gap-x-10">
                            {videos.map((item, i) => {
                              const meta = videoMeta(item);
                              const tags = item.tags.slice(0, 3).join(" · ");
                              return (
                                <figure key={item.id} className="flex flex-col">
                                  <UgcVideoTile
                                    video={toVideo(item, rawHandle)}
                                    onPlay={props.onPlay}
                                    variant="clean"
                                  />
                                  <figcaption className="mt-4">
                                    <Rule color={foreground} strength={0.16} />
                                    <div className="mt-3 flex gap-3">
                                      <span
                                        className="pt-0.5 text-[10px] tracking-[0.2em]"
                                        style={{ color: accent }}
                                      >
                                        {pad(i + 1)}
                                      </span>
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium leading-snug">
                                          {item.title ?? item.description ?? "Untitled"}
                                        </p>
                                        {meta || tags ? (
                                          <p className="mt-1.5 text-[10px] uppercase tracking-[0.18em] opacity-50">
                                            {meta ?? tags}
                                          </p>
                                        ) : null}
                                      </div>
                                    </div>
                                  </figcaption>
                                </figure>
                              );
                            })}
                          </div>
                        ) : null}

                        {others.length ? (
                          <div className="flex flex-col">
                            {others.map((item, i) => (
                              <a
                                key={item.id}
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                className="group block py-5"
                              >
                                <Rule color={foreground} strength={0.16} />
                                <div className="mt-4 flex items-baseline gap-4">
                                  <span
                                    className="text-[10px] tracking-[0.2em]"
                                    style={{ color: accent }}
                                  >
                                    {pad(i + 1)}
                                  </span>
                                  <span className="text-[10px] uppercase tracking-[0.24em] opacity-45">
                                    {item.type}
                                  </span>
                                  <span className="flex-1 text-base leading-snug transition group-hover:opacity-60">
                                    {item.title ?? item.url}
                                  </span>
                                  <span className="text-xs opacity-40 transition group-hover:opacity-100">
                                    ↗
                                  </span>
                                </div>
                                {item.description ? (
                                  <p className="mt-1.5 pl-8 text-sm leading-relaxed opacity-55">
                                    {item.description}
                                  </p>
                                ) : null}
                              </a>
                            ))}
                          </div>
                        ) : null}

                        {!videos.length && !others.length ? (
                          <p className="text-sm italic opacity-50">No work added yet.</p>
                        ) : null}
                      </div>
                    ) : null}

                    {section.type === "stats" ? (
                      <div>
                        {metrics.length ? (
                          <div className="grid grid-cols-2 gap-x-8 gap-y-10 @2xl:grid-cols-4">
                            {metrics.map((metric) => (
                              <div key={metric.label} className="flex flex-col">
                                <Rule color={foreground} strength={0.3} />
                                <p
                                  className="mt-4 break-words text-4xl font-light tabular-nums tracking-[-0.04em] @2xl:text-5xl"
                                  style={{ fontFamily: DISPLAY }}
                                >
                                  {metric.value}
                                </p>
                                <p className="mt-2 text-[9px] uppercase tracking-[0.26em] opacity-55">
                                  {metric.label}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm italic opacity-50">
                            Numbers arrive with your videos.
                          </p>
                        )}
                        {section.body ? (
                          <p className="mt-8 max-w-lg text-sm leading-relaxed opacity-65">
                            {section.body}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {section.type === "testimonials" ? (
                      <div className="flex gap-5">
                        <span
                          aria-hidden
                          className="select-none text-5xl leading-[0.7]"
                          style={{ color: accent, fontFamily: DISPLAY }}
                        >
                          “
                        </span>
                        <p className="whitespace-pre-line text-lg leading-[1.7] opacity-85">
                          {section.body}
                        </p>
                      </div>
                    ) : null}

                    {section.type === "contact" ? (
                      <div
                        className="border-l pl-6"
                        style={{ borderColor: foreground }}
                      >
                        <p className="whitespace-pre-line text-lg leading-[1.7] opacity-85">
                          {section.body}
                        </p>
                      </div>
                    ) : null}

                    {section.type === "about" ||
                    section.type === "brands" ||
                    section.type === "custom" ? (
                      <p
                        className={`whitespace-pre-line text-[15px] leading-[1.85] opacity-85 @2xl:text-base ${
                          section.type === "about" && firstAboutIndex === index
                            ? "first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-[3.2em] first-letter:font-semibold first-letter:leading-[0.7]"
                            : ""
                        }`}
                      >
                        {section.body}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        {/* ── Colophon ─────────────────────────────────────────────── */}
        <footer className="mt-24 @2xl:mt-32">
          <span
            aria-hidden
            className="mb-6 block h-px w-16"
            style={{ backgroundColor: accent }}
          />
          <Rule color={foreground} strength={0.4} />
          <div className="mt-8 flex flex-col gap-8 @2xl:flex-row @2xl:items-end @2xl:justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.3em] opacity-55">
                Let&apos;s work together
              </p>
              <p
                className="mt-3 text-3xl tracking-[-0.02em] @2xl:text-4xl"
                style={{ fontFamily: DISPLAY }}
              >
                {creator.name}
              </p>
              {handle ? (
                <p className="mt-2 text-[10px] uppercase tracking-[0.3em] opacity-55">
                  {handle}
                </p>
              ) : null}
            </div>
            <MadeWith className="opacity-50 @2xl:mb-1" />
          </div>
        </footer>
      </div>
    </div>
  );
}
