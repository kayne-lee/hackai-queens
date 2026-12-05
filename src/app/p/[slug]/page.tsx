import { notFound } from "next/navigation";

import { PortfolioView } from "~/components/portfolio/portfolio-view";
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
