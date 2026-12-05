import { notFound } from "next/navigation";

import {
  parseJson,
  parseStringArray,
  portfolioThemeSchema,
  zPortfolioSections,
} from "~/lib/json";
import { db } from "~/server/db";

export default async function PublicPortfolioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const portfolio = await db.dynamicPortfolio.findUnique({
    where: { slug },
    include: {
      creator: {
        include: {
          user: { select: { username: true, name: true } },
          portfolioItems: true,
        },
      },
    },
  });

  if (!portfolio || !portfolio.published) notFound();

  const theme = parseJson(portfolio.theme, portfolioThemeSchema, {
    background: "#deeefa",
    foreground: "#082338",
    accent: "#5aa9e6",
  });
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
        backgroundColor: theme.background ?? "#deeefa",
        color: theme.foreground ?? "#082338",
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
          <p className="text-sm font-semibold uppercase tracking-[0.2em] opacity-60">
            UGC Portfolio
          </p>
          <h1
            className={
              portfolio.templateId === "bold"
                ? "mt-3 text-5xl font-extrabold"
                : "mt-3 text-4xl font-bold"
            }
            style={{ color: theme.foreground }}
          >
            {portfolio.title ?? creatorName}
          </h1>
          <p className="mt-2 opacity-70">
            {creatorName}
            {portfolio.creator.city ? ` · ${portfolio.creator.city}` : ""}
            {portfolio.creator.handleIg
              ? ` · ${portfolio.creator.handleIg}`
              : ""}
          </p>
        </header>

        <div className="mt-12 flex flex-col gap-10">
          {sections.map((section) => {
            if (section.type === "videos") {
              const sectionItems = (section.itemIds ?? [])
                .map((id) => itemById.get(id))
                .filter((item): item is (typeof items)[number] => Boolean(item));
              return (
                <section key={section.id}>
                  <h2 className="text-xl font-bold">{section.title}</h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {sectionItems.length ? (
                      sectionItems.map((item) => (
                        <a
                          key={item.id}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-2xl bg-white/70 p-4 shadow-sm outline-offset-2 hover:outline hover:outline-2"
                          style={{ outlineColor: theme.accent }}
                        >
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title ?? "Video thumbnail"}
                              loading="lazy"
                              className="mb-3 aspect-video w-full rounded-xl object-cover"
                            />
                          ) : (
                            <div className="mb-3 flex aspect-video w-full items-center justify-center rounded-xl bg-black/10 text-xs font-semibold uppercase tracking-wide opacity-50">
                              {item.type}
                            </div>
                          )}
                          <p className="text-xs font-semibold uppercase tracking-wide opacity-60">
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
                <h2 className="text-xl font-bold">{section.title}</h2>
                <p className="mt-2 whitespace-pre-line leading-relaxed opacity-80">
                  {section.body}
                </p>
              </section>
            );
          })}
        </div>

        <footer className="mt-16 text-center text-sm opacity-60">
          Let&apos;s work together · {creatorName}
        </footer>
      </div>
    </main>
  );
}
