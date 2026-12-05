"use client";

import { UgcVideoTile } from "~/components/creator/ugc-video";
import {
  MadeWith,
  handleOf,
  metricsFor,
  profileLink,
  sectionItems,
  splitItems,
  toVideo,
  type TemplateProps,
} from "./shared";

function Heading({ title, accent }: { title?: string; accent: string }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="h-5 w-1.5 rounded-sm"
        style={{ backgroundColor: accent }}
      />
      <h2 className="text-xl font-bold">{title}</h2>
    </div>
  );
}

/** Neo-brutalist template: ink borders, hard shadows, chunky radii. */
export default function ClassicTemplate({
  title,
  theme,
  creator,
  sections,
  items,
  onPlay,
  fontFamily,
  preview,
}: TemplateProps) {
  const background = theme.background ?? "#deeefa";
  const foreground = theme.foreground ?? "#082338";
  const accent = theme.accent ?? "#5aa9e6";
  const handle = handleOf(creator);
  const contactLink = profileLink(creator);

  const itemById = new Map(items.map((item) => [item.id, item]));

  return (
    <div
      style={{ backgroundColor: background, color: foreground, fontFamily }}
      className="@container min-h-full px-4 py-12"
    >
      <div className="mx-auto max-w-3xl">
        <header className="text-center">
          <h1
            className="text-4xl font-bold tracking-tight"
            style={{ color: foreground }}
          >
            {title ?? creator.name}
          </h1>
          <p className="mt-2 text-sm font-medium opacity-70">
            {creator.name}
            {creator.city ? ` · ${creator.city}` : ""}
            {handle ? ` · ${handle}` : ""}
          </p>
        </header>

        <div className="mt-12 flex flex-col gap-10">
          {sections.map((section) => {
            if (section.type === "videos") {
              const { videos, others } = splitItems(
                sectionItems(section, itemById),
              );
              return (
                <section key={section.id}>
                  <Heading title={section.title} accent={accent} />
                  {videos.length ? (
                    <div className="mt-4 grid grid-cols-2 gap-3 @2xl:grid-cols-3">
                      {videos.map((item) => (
                        <UgcVideoTile
                          key={item.id}
                          video={toVideo(item, handle)}
                          onPlay={onPlay}
                        />
                      ))}
                    </div>
                  ) : null}
                  {others.length ? (
                    <div className="mt-4 grid gap-3 @2xl:grid-cols-2">
                      {others.map((item) => (
                        <a
                          key={item.id}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-2xl border-2 bg-white/80 p-4 outline-offset-2 transition hover:-translate-y-0.5"
                          style={{
                            borderColor: foreground,
                            boxShadow: `4px 4px 0 0 ${accent}`,
                          }}
                        >
                          <p className="text-xs font-bold uppercase tracking-wide opacity-60">
                            {item.type}
                          </p>
                          <p className="mt-1 font-semibold">
                            {item.title ?? item.url}
                          </p>
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {!videos.length && !others.length ? (
                    <p className="mt-2 text-sm opacity-70">No work added yet.</p>
                  ) : null}
                </section>
              );
            }

            if (section.type === "stats") {
              const metrics = metricsFor(section, creator);
              if (!metrics.length && !section.body && !preview) return null;
              return (
                <section key={section.id}>
                  <Heading title={section.title} accent={accent} />
                  {metrics.length ? (
                    <div className="mt-4 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
                      {metrics.map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-2xl border-2 bg-white/80 p-3 text-center"
                          style={{
                            borderColor: foreground,
                            boxShadow: `3px 3px 0 ${accent}`,
                          }}
                        >
                          <p
                            className="text-2xl font-black tabular-nums break-words"
                            style={{ color: foreground }}
                          >
                            {metric.value}
                          </p>
                          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide opacity-60">
                            {metric.label}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {section.body ? (
                    <p className="mt-3 text-sm leading-relaxed opacity-70">
                      {section.body}
                    </p>
                  ) : null}
                </section>
              );
            }

            // Performance/charts are hidden for now.
            if (section.type === "charts") return null;

            return (
              <section key={section.id}>
                <Heading title={section.title} accent={accent} />
                <p className="mt-2 whitespace-pre-line leading-relaxed opacity-80">
                  {section.body}
                </p>
              </section>
            );
          })}
        </div>

        <footer
          className="mt-16 border-t-2 pt-6 text-center text-sm font-medium opacity-70"
          style={{ borderColor: foreground }}
        >
          {creator.name}
          {creator.city ? ` · ${creator.city}` : ""}
          {contactLink ? (
            <>
              {" · "}
              <a
                href={contactLink.href}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {contactLink.handle}
              </a>
            </>
          ) : null}
          <MadeWith className="mt-4" />
        </footer>
      </div>
    </div>
  );
}
