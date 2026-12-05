import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { BRAND, BrandMark } from "~/components/brand";
import { Markdown } from "~/components/ui/markdown";
import {
  parseJson,
  parseStringArray,
  portfolioThemeSchema,
  zPortfolioSections,
} from "~/lib/json";
import { db } from "~/server/db";

// Shared by generateMetadata and the page, so the DB is hit once per request.
const getPortfolio = cache((slug: string) =>
  db.dynamicPortfolio.findUnique({
    where: { slug },
    include: {
      creator: {
        include: {
          user: { select: { username: true, name: true } },
          portfolioItems: true,
        },
      },
    },
  }),
);

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const portfolio = await getPortfolio(slug);
  if (!portfolio?.published) {
    return { title: "Portfolio not found", robots: { index: false } };
  }
  const name =
    portfolio.creator.name ??
    portfolio.creator.user.name ??
    portfolio.creator.user.username;
  const title = portfolio.title ? `${portfolio.title} | ${name}` : name;
  const description = `${name}'s UGC portfolio${
    portfolio.creator.city ? ` · ${portfolio.creator.city}` : ""
  }, made with ${BRAND.name}.`;
  return {
    title,
    description,
    openGraph: { title, description, type: "profile" },
  };
}

export default async function PublicPortfolioPage({ params }: Props) {
  const { slug } = await params;
  const portfolio = await getPortfolio(slug);

  if (!portfolio || !portfolio.published) notFound();

  const theme = parseJson(portfolio.theme, portfolioThemeSchema, {
    background: "#deeefa",
    foreground: "#082338",
    accent: "#5aa9e6",
  });
  const background = theme.background ?? "#deeefa";
  const foreground = theme.foreground ?? "#082338";
  const accent = theme.accent ?? "#5aa9e6";
  const sections = parseJson(portfolio.sections, zPortfolioSections, []);

  const items = portfolio.creator.portfolioItems.map((item) => ({
    id: item.id,
    type: item.type,
    url: item.url,
    thumbnailUrl: item.thumbnailUrl,
    title: item.title,
    description: item.description,
    tags: parseStringArray(item.tags),
  }));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const creatorName =
    portfolio.creator.name ??
    portfolio.creator.user.name ??
    portfolio.creator.user.username;

  return (
    <main
      style={{
        backgroundColor: background,
        color: foreground,
        minHeight: "100vh",
      }}
      className="px-4 py-16"
    >
      <div
        className={
          portfolio.templateId === "bold"
            ? "mx-auto max-w-4xl"
            : portfolio.templateId === "minimal"
              ? "mx-auto max-w-2xl"
              : "mx-auto max-w-3xl"
        }
      >
        <header className="text-center">
          <p
            className="inline-block border-2 px-3 py-1 text-xs font-black tracking-[0.2em] uppercase"
            style={{
              borderColor: foreground,
              boxShadow: `3px 3px 0 ${accent}`,
            }}
          >
            UGC Portfolio
          </p>
          <h1
            className={
              portfolio.templateId === "bold"
                ? "mt-5 text-5xl font-extrabold tracking-tight"
                : "mt-5 text-4xl font-bold tracking-tight"
            }
            style={{ color: foreground }}
          >
            {portfolio.title ?? creatorName}
          </h1>
          <p className="mt-2 text-sm font-medium opacity-70">
            {creatorName}
            {portfolio.creator.city ? ` · ${portfolio.creator.city}` : ""}
            {portfolio.creator.handleTiktok
              ? ` · ${portfolio.creator.handleTiktok}`
              : portfolio.creator.handleIg
                ? ` · ${portfolio.creator.handleIg}`
                : ""}
          </p>
        </header>

        <div className="mt-12 flex flex-col gap-10">
          {sections.map((section) => {
            if (section.type === "videos") {
              const sectionItems = (section.itemIds ?? [])
                .map((id) => itemById.get(id))
                .filter((item): item is (typeof items)[number] =>
                  Boolean(item),
                );
              return (
                <section key={section.id}>
                  <div className="flex items-center gap-3">
                    <span
                      className="h-5 w-1.5 rounded-sm"
                      style={{ backgroundColor: accent }}
                    />
                    <h2 className="text-xl font-bold">{section.title}</h2>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {sectionItems.length ? (
                      sectionItems.map((item) => (
                        <a
                          key={item.id}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-chunky bg-bright-snow block border-2 p-4 outline-offset-2 transition hover:-translate-y-0.5"
                          style={{
                            borderColor: foreground,
                            boxShadow: `4px 4px 0 0 ${accent}`,
                          }}
                        >
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title ?? "Video thumbnail"}
                              loading="lazy"
                              className="mb-3 aspect-video w-full rounded-lg border-2 object-cover"
                              style={{ borderColor: foreground }}
                            />
                          ) : (
                            <div
                              className="bg-cool-sky-900 mb-3 flex aspect-video w-full items-center justify-center rounded-lg border-2 text-xs font-bold tracking-wide uppercase opacity-60"
                              style={{ borderColor: foreground }}
                            >
                              {item.type}
                            </div>
                          )}
                          <p className="text-xs font-bold tracking-wide uppercase opacity-60">
                            {item.type}
                          </p>
                          <p className="mt-1 font-semibold">
                            {item.title ?? item.url}
                          </p>
                          {item.description ? (
                            <p className="mt-1 text-sm opacity-70">
                              {item.description}
                            </p>
                          ) : null}
                          <p className="mt-2 truncate text-xs opacity-50">
                            {item.url}
                          </p>
                        </a>
                      ))
                    ) : (
                      <p className="text-sm opacity-70">No work added yet.</p>
                    )}
                  </div>
                </section>
              );
            }

            return (
              <section key={section.id}>
                <div className="flex items-center gap-3">
                  <span
                    className="h-5 w-1.5 rounded-sm"
                    style={{ backgroundColor: accent }}
                  />
                  <h2 className="text-xl font-bold">{section.title}</h2>
                </div>
                <p className="mt-2 leading-relaxed whitespace-pre-line opacity-80">
                  {section.body}
                </p>
              </section>
            );
          })}

          {portfolio.creator.brandPlan ? (
            <section>
              <div className="flex items-center gap-3">
                <span
                  className="h-5 w-1.5 rounded-sm"
                  style={{ backgroundColor: accent }}
                />
                <h2 className="text-xl font-bold">Personal Brand Plan</h2>
              </div>
              <div className="mt-2 opacity-80">
                <Markdown>{portfolio.creator.brandPlan}</Markdown>
              </div>
            </section>
          ) : null}
        </div>

        <footer
          className="mt-16 border-t-2 pt-6 text-center text-sm font-medium opacity-70"
          style={{ borderColor: foreground }}
        >
          Let&apos;s work together · {creatorName}
          <Link
            href="/"
            className="mt-4 flex items-center justify-center gap-2 text-xs font-bold tracking-[0.15em] uppercase opacity-80 transition hover:opacity-100"
          >
            <BrandMark variant="flat" className="h-4 w-4" />
            Made with {BRAND.name}
          </Link>
        </footer>
      </div>
    </main>
  );
}
