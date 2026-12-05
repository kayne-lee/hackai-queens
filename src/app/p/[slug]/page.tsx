import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { BRAND } from "~/components/brand";
import { PortfolioView } from "~/components/portfolio/portfolio-view";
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
  const description = `${name}'s creator portfolio${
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

  if (!portfolio?.published) notFound();

  const theme = parseJson(portfolio.theme, portfolioThemeSchema, {
    background: "#deeefa",
    foreground: "#082338",
    accent: "#5aa9e6",
  });
  const sections = parseJson(portfolio.sections, zPortfolioSections, []);

  const creatorName =
    portfolio.creator.name ??
    portfolio.creator.user.name ??
    portfolio.creator.user.username;

  return (
    <main>
      <PortfolioView
        title={portfolio.title}
        templateId={portfolio.templateId}
        theme={theme}
        creator={{
          name: creatorName,
          handleTiktok: portfolio.creator.handleTiktok,
          handleIg: portfolio.creator.handleIg,
          city: portfolio.creator.city,
          followerCount: portfolio.creator.followerCount,
          avgViews: portfolio.creator.avgViews,
          totalVideos: portfolio.creator.totalVideos,
          totalLikes: portfolio.creator.totalLikes,
        }}
        sections={sections}
        items={portfolio.creator.portfolioItems.map((item) => ({
          id: item.id,
          type: item.type,
          url: item.url,
          thumbnailUrl: item.thumbnailUrl,
          title: item.title,
          description: item.description,
          tags: parseStringArray(item.tags),
          views: item.views,
          likes: item.likes,
          shares: item.shares,
        }))}
      />
    </main>
  );
}
