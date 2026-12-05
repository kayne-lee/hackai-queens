/**
 * Creates (or refreshes) the demo creator's sample portfolio that the landing
 * page links to. Called from seed.ts; also runnable on its own without
 * re-seeding or live scraping:
 *
 *   bun prisma/sample-portfolio.ts
 */
import { PrismaClient } from "../generated/prisma";
import { SAMPLE_PORTFOLIO_SLUG } from "../src/lib/sample";

export async function seedSamplePortfolio(db: PrismaClient) {
  const creator = await db.creatorProfile.findFirst({
    where: { user: { username: "demo" } },
    include: { portfolioItems: { orderBy: { createdAt: "asc" } } },
  });
  if (!creator) {
    console.log("  No demo creator; skipping the sample portfolio.");
    return null;
  }

  const videoIds = creator.portfolioItems
    .filter((item) => item.type === "VIDEO")
    .map((item) => item.id);

  const compact = (value: number | null | undefined) =>
    value == null ? "—" : Intl.NumberFormat("en", { notation: "compact" }).format(value);

  const sections = [
    {
      id: "about",
      type: "about",
      title: "About",
      body: "Hi, I'm Maya. I make approachable food and lifestyle videos for Austin restaurants and shops: hook-first, vertical, and built to drive visits.",
    },
    { id: "work", type: "videos", title: "Selected work", itemIds: videoIds },
    {
      id: "stats",
      type: "stats",
      title: "Reach",
      body: `${creator.followerCount?.toLocaleString() ?? "—"} followers · ${
        creator.avgViews?.toLocaleString() ?? "—"
      } avg views`,
      metrics: [
        { label: "Followers", value: compact(creator.followerCount) },
        { label: "Avg views", value: compact(creator.avgViews) },
        { label: "Videos", value: compact(creator.totalVideos) },
        { label: "Total likes", value: compact(creator.totalLikes) },
      ],
    },
    { id: "charts", type: "charts", title: "Performance", itemIds: videoIds },
    {
      id: "contact",
      type: "contact",
      title: "Work with me",
      body: `DM ${creator.handleTiktok ?? creator.handleIg ?? "me"} or reply to this link.`,
    },
  ];

  const data = {
    creatorId: creator.id,
    templateId: "classic",
    title: "Food & lifestyle videos for local spots",
    theme: JSON.stringify({
      background: "#f9f9f9",
      foreground: "#082338",
      accent: "#ff6392",
    }),
    sections: JSON.stringify(sections),
    published: true,
  };

  return db.dynamicPortfolio.upsert({
    where: { slug: SAMPLE_PORTFOLIO_SLUG },
    update: data,
    create: { slug: SAMPLE_PORTFOLIO_SLUG, ...data },
  });
}

// Run directly (not when imported by seed.ts).
if (process.argv[1]?.endsWith("sample-portfolio.ts")) {
  const db = new PrismaClient();
  seedSamplePortfolio(db)
    .then((portfolio) => {
      if (portfolio) console.log(`Sample portfolio ready at /p/${portfolio.slug}`);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => void db.$disconnect());
}
