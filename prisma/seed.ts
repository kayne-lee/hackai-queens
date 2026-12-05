import { PrismaClient } from "../generated/prisma";
import { hashPassword } from "../src/server/auth/password";
import { closeOpenCodeHost } from "../src/server/opencode/client";
import { DISCOVERY_CITIES, importCitySnapshot } from "../src/server/discovery";
import { seedSamplePortfolio } from "./sample-portfolio";
import { scraperService } from "../src/server/scrape";
import type { ScrapeResult } from "../src/lib/json";

const db = new PrismaClient();

const DEMO_PASSWORD = "demo1234";

type SeedCreator = {
  username: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  niche: string[];
  tiktok: string;
  followers: number;
  views: number;
  bio: string;
};

type SeedBusiness = {
  username: string;
  name: string;
  category: string;
  city: string;
  lat: number;
  lng: number;
  ig: string;
  website: string;
  budgetMin: number;
  budgetMax: number;
  answers: { question: string; answer: string }[];
};

const creators: SeedCreator[] = [
  {
    username: "demo",
    name: "Maya Chen",
    city: "Austin, TX",
    lat: 30.2672,
    lng: -97.7431,
    niche: ["food", "lifestyle"],
    tiktok: "@mayaeats",
    followers: 48200,
    views: 21000,
    bio: "Austin food + lifestyle creator. I make approachable recipe and restaurant videos.",
  },
  {
    // Kingston, ON creator: sees the pre-scraped local businesses
    // (prisma/data/local-businesses.kingston-on.json) on their dashboard.
    username: "ygk",
    name: "Ava Moreau",
    city: "Kingston, ON",
    lat: 44.2312,
    lng: -76.486,
    niche: ["food", "coffee", "lifestyle"],
    tiktok: "@avaeatsygk",
    followers: 9400,
    views: 6100,
    bio: "Queen's student reviewing Kingston cafes, brunch spots and local shops.",
  },
  {
    username: "jordan",
    name: "Jordan Ellis",
    city: "Austin, TX",
    lat: 30.2849,
    lng: -97.7341,
    niche: ["fitness", "wellness"],
    tiktok: "@jordanmoves",
    followers: 128000,
    views: 64000,
    bio: "Strength coach turning local gyms into content gold.",
  },
  {
    username: "priya",
    name: "Priya Raman",
    city: "Round Rock, TX",
    lat: 30.5082,
    lng: -97.6789,
    niche: ["beauty", "skincare"],
    tiktok: "@priyaglow",
    followers: 76500,
    views: 33000,
    bio: "Skincare science, simplified. Local spa + derm partnerships.",
  },
  {
    username: "leo",
    name: "Leo Martinez",
    city: "Cedar Park, TX",
    lat: 30.5052,
    lng: -97.8203,
    niche: ["coffee", "food"],
    tiktok: "@leobrews",
    followers: 22000,
    views: 9800,
    bio: "Coffee shop hunter. Small-batch roasters are my favourite collabs.",
  },
];

const businesses: SeedBusiness[] = [
  {
    username: "brand",
    name: "Verde Taqueria",
    category: "Restaurant",
    city: "Austin, TX",
    lat: 30.2711,
    lng: -97.7444,
    ig: "@verdetacos",
    website: "https://verdetacos.example.com",
    budgetMin: 300,
    budgetMax: 900,
    answers: [
      { question: "What kind of business are you?", answer: "Fast-casual taqueria with 2 locations." },
      { question: "What kind of creators are you looking for?", answer: "Local food creators who can film short recipe + review videos." },
    ],
  },
  {
    username: "pulsefit",
    name: "PulseFit Studio",
    category: "Fitness",
    city: "Austin, TX",
    lat: 30.2905,
    lng: -97.7412,
    ig: "@pulsefitatx",
    website: "https://pulsefit.example.com",
    budgetMin: 400,
    budgetMax: 1200,
    answers: [
      { question: "What kind of business are you?", answer: "Boutique strength + mobility studio." },
      { question: "What creators are you looking for?", answer: "Fitness creators comfortable on camera teaching a class snippet." },
    ],
  },
  {
    username: "glowspa",
    name: "Glow Aesthetics",
    category: "Beauty/Spa",
    city: "Round Rock, TX",
    lat: 30.5021,
    lng: -97.6801,
    ig: "@glowspa",
    website: "https://glowspa.example.com",
    budgetMin: 250,
    budgetMax: 800,
    answers: [
      { question: "What kind of business are you?", answer: "Medical spa offering facials and skin treatments." },
      { question: "What creators are you looking for?", answer: "Skincare creators who explain treatments honestly." },
    ],
  },
];

const knownDeals = [
  { businessHandle: "@verdetacos", creatorHandle: "@mayaeats", platform: "INSTAGRAM", stage: "ACTIVE" },
  { businessHandle: "@verdetacos", creatorHandle: "@leobrews", platform: "TIKTOK", stage: "PAST" },
  { businessHandle: "@pulsefitatx", creatorHandle: "@jordanmoves", platform: "INSTAGRAM", stage: "ACTIVE" },
  { businessHandle: "@glowspa", creatorHandle: "@priyaglow", platform: "INSTAGRAM", stage: "ACTIVE" },
];

const NICHES = [
  "food",
  "fitness",
  "beauty",
  "skincare",
  "coffee",
  "travel",
  "fashion",
  "tech",
  "gaming",
  "music",
  "lifestyle",
  "comedy",
];

function deriveNiche(text: string): string[] {
  const lower = text.toLowerCase();
  const found = NICHES.filter((niche) => lower.includes(niche));
  return found.length ? [...new Set(found)].slice(0, 4) : ["lifestyle", "ugc"];
}

function postTimestamp(postedAt: string | undefined): number {
  if (!postedAt) return Number.NEGATIVE_INFINITY;
  const time = Date.parse(postedAt);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

function hashtags(text: string | undefined): string[] {
  if (!text) return [];
  const matches = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [
    ...new Set(matches.map((tag) => tag.slice(1).toLowerCase())),
  ].slice(0, 8);
}

async function scrapeProfiles() {
  console.log("Scraping the live TikTok profile with the app's scraper service…");
  console.log("  → TikTok @naveini");

  // Creators are TikTok-first: TikTok is viewable without logging in, so this
  // is the reliable scrape. Instagram is reserved for the business side.
  // Stream the agent's progress so a slow scrape isn't a silent black box.
  const tiktok = await scraperService.tiktok("naveini", {
    maxPosts: 10,
    onProgress: (update) => {
      for (const step of update.steps) {
        console.log(`    · ${step.label}`);
      }
    },
  });

  if (tiktok.degraded) {
    console.log(`  TikTok: degraded — ${tiktok.note ?? "no data"}`);
  } else {
    console.log(
      `  TikTok: ok — ${tiktok.displayName ?? "?"} · ${
        tiktok.followerCount ?? "?"
      } followers · ${tiktok.posts?.length ?? 0} posts`,
    );
  }

  return tiktok;
}

async function seedScrapedCreator(
  tiktok: ScrapeResult,
  passwordHash: string,
) {
  const posts = tiktok.posts ?? [];
  const name = tiktok.displayName ?? "Naveen";
  const bio =
    tiktok.bio ??
    "UGC creator making short-form content for local brands.";
  const followers = tiktok.followerCount ?? 0;
  const avgViews = tiktok.avgViews ?? 0;
  const city = tiktok.city ?? undefined;
  const niche = deriveNiche(
    `${bio} ${posts.map((post) => post.caption ?? "").join(" ")}`,
  );

  // Latest 10 TikTok videos (newest first; preserve the model's order when
  // timestamps are missing).
  const latestVideos = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => Boolean(post.url))
    .sort((a, b) => {
      const delta =
        postTimestamp(b.post.postedAt) - postTimestamp(a.post.postedAt);
      return delta !== 0 ? delta : a.index - b.index;
    })
    .slice(0, 10)
    .map(({ post }) => post);

  const user = await db.user.create({
    data: {
      username: "naveini",
      passwordHash,
      name,
      role: "CREATOR",
      creatorProfile: {
        create: {
          name,
          handleTiktok: "@naveini",
          bio,
          niche: JSON.stringify(niche),
          city,
          followerCount: followers || null,
          avgViews: avgViews || null,
          followingCount: tiktok.followingCount ?? null,
          totalVideos: tiktok.totalVideos ?? null,
          totalLikes: tiktok.totalLikes ?? null,
          statsUpdatedAt: new Date(),
          portfolioItems: {
            create: latestVideos.map((post, index) => ({
              type: "VIDEO",
              url: post.url!,
              thumbnailUrl: post.thumbnail,
              title: (post.caption ?? `Post ${index + 1}`).slice(0, 100),
              description: post.caption,
              tags: JSON.stringify(
                hashtags(post.caption).length
                  ? hashtags(post.caption)
                  : niche,
              ),
              views: post.views,
              likes: post.likes,
              shares: post.shares,
              postedAt: post.postedAt ? new Date(post.postedAt) : undefined,
            })),
          },
        },
      },
    },
    include: { creatorProfile: true },
  });

  // Turn tagged handles on scraped posts into known brand deals.
  let deals = 0;
  for (const post of posts) {
    for (const tag of post.taggedHandles ?? []) {
      const isAd = /#ad|#partner|sponsored|collab/i.test(post.caption ?? "");
      try {
        await db.knownDeal.upsert({
          where: {
            businessHandle_creatorHandle_platform_postUrl: {
              businessHandle: tag,
              creatorHandle: "@naveini",
              platform: "TIKTOK",
              postUrl: post.url ?? "",
            },
          },
          update: {},
          create: {
            businessHandle: tag,
            creatorHandle: "@naveini",
            platform: "TIKTOK",
            postUrl: post.url ?? "",
            caption: post.caption,
            stage: isAd ? "ACTIVE" : "PAST",
          },
        });
        deals += 1;
      } catch {
        // ignore duplicate / malformed deals
      }
    }
  }

  console.log(
    `  Seeded scraped creator @naveini (${niche.join(", ")}) with ${
      latestVideos.length
    } latest videos and ${deals} brand deals.`,
  );

  return user;
}

async function main() {
  // Scrape first (before clearing) so a slow/failed scrape still lets us seed.
  const tiktok = await scrapeProfiles();

  console.log("Clearing existing data…");
  await db.match.deleteMany();
  await db.dynamicPortfolio.deleteMany();
  await db.portfolioItem.deleteMany();
  await db.connection.deleteMany();
  await db.businessAnswer.deleteMany();
  await db.knownDeal.deleteMany();
  await db.job.deleteMany();
  await db.creatorProfile.deleteMany();
  await db.businessProfile.deleteMany();
  await db.session.deleteMany();
  await db.account.deleteMany();
  await db.user.deleteMany();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  console.log("Seeding static creators…");
  for (const [index, creator] of creators.entries()) {
    // Plausible cached stats so the demo portfolio renders tiles + charts.
    const mkStats = (views: number) => ({
      views,
      likes: Math.round(views * 0.09),
      shares: Math.round(views * 0.012),
    });
    const v1 = Math.round(creator.views * 1.8);
    const v2 = Math.round(creator.views * 1.2);
    const portfolio = [
      {
        type: "VIDEO",
        url: `https://videos.example.com/${creator.username}-1.mp4`,
        title: `${creator.niche[0] ?? "lifestyle"} spotlight`,
        description: "A 32-second vertical video made for a local brand.",
        tags: JSON.stringify([creator.niche[0] ?? "lifestyle", "ugc"]),
        ...mkStats(v1),
        postedAt: new Date(Date.now() - 6 * 86_400_000),
      },
      {
        type: "VIDEO",
        url: `https://videos.example.com/${creator.username}-2.mp4`,
        title: "Taste test / before & after",
        description: "Hook-first short-form video with a strong CTA.",
        tags: JSON.stringify([creator.niche[1] ?? "lifestyle", "tutorial"]),
        ...mkStats(v2),
        postedAt: new Date(Date.now() - 20 * 86_400_000),
      },
      {
        type: "LINK",
        url: `https://portfolio.example.com/${creator.username}`,
        title: "Full portfolio",
        description: "Website with past brand work and testimonials.",
        tags: JSON.stringify(["portfolio"]),
      },
    ];

    await db.user.create({
      data: {
        username: creator.username,
        passwordHash,
        name: creator.name,
        role: "CREATOR",
        creatorProfile: {
          create: {
            name: creator.name,
            handleTiktok: creator.tiktok,
            bio: creator.bio,
            niche: JSON.stringify(creator.niche),
            city: creator.city,
            lat: creator.lat,
            lng: creator.lng,
            followerCount: creator.followers,
            avgViews: creator.views,
            followingCount: 180 + index * 40,
            totalVideos: 60 + index * 25,
            totalLikes: Math.round(creator.followers * 18),
            statsUpdatedAt: new Date(),
            portfolioItems: { create: portfolio },
          },
        },
      },
    });

    console.log(`  creator ${index + 1}/${creators.length}: ${creator.username}`);
  }

  console.log("Seeding scraped creator @naveini…");
  await seedScrapedCreator(tiktok, passwordHash);

  console.log("Seeding businesses…");
  for (const business of businesses) {
    await db.user.create({
      data: {
        username: business.username,
        passwordHash,
        name: business.name,
        role: "BUSINESS",
        businessProfile: {
          create: {
            name: business.name,
            igHandle: business.ig,
            websiteUrl: business.website,
            category: business.category,
            city: business.city,
            lat: business.lat,
            lng: business.lng,
            budgetMin: business.budgetMin,
            budgetMax: business.budgetMax,
            summary: JSON.stringify({
              summary: `${business.name} is a ${business.category.toLowerCase()} in ${business.city}.`,
              category: business.category,
            }),
            answers: { create: business.answers },
          },
        },
      },
    });
  }

  console.log("Seeding known deals…");
  for (const deal of knownDeals) {
    await db.knownDeal.create({
      data: {
        businessHandle: deal.businessHandle,
        creatorHandle: deal.creatorHandle,
        platform: deal.platform,
        stage: deal.stage,
        postUrl: `https://instagram.com/p/${deal.creatorHandle.replace("@", "")}-${Date.now()}`,
      },
    });
  }

  console.log("Seeding mutual connections for demo creator…");
  const demoCreator = await db.creatorProfile.findFirst({
    where: { user: { username: "demo" } },
  });
  if (demoCreator) {
    const mutuals = [
      { otherHandle: "@jordanmoves", platform: "INSTAGRAM", displayName: "Jordan Ellis", isMutual: true },
      { otherHandle: "@priyaglow", platform: "INSTAGRAM", displayName: "Priya Raman", isMutual: true },
      { otherHandle: "@foodwithsam", platform: "INSTAGRAM", displayName: "Sam Rivera", isMutual: true },
      { otherHandle: "@austinbites", platform: "TIKTOK", displayName: "Austin Bites", isMutual: false },
    ];
    for (const mutual of mutuals) {
      await db.connection.create({
        data: { creatorId: demoCreator.id, ...mutual },
      });
    }
  }

  console.log("Seeding sample portfolio…");
  await seedSamplePortfolio(db);

  console.log("Seeding starter matches…");
  const verdetacos = await db.businessProfile.findFirst({
    where: { user: { username: "brand" } },
  });
  if (verdetacos) {
    const candidates = await db.creatorProfile.findMany({
      where: { user: { username: { in: ["demo", "leo", "naveini"] } } },
    });
    for (const candidate of candidates) {
      await db.match.create({
        data: {
          businessId: verdetacos.id,
          creatorId: candidate.id,
          score: candidate.userId === demoCreator?.userId ? 0.92 : 0.8,
          reason:
            "Local creator whose audience overlaps with your taqueria crowd.",
        },
      });
    }
  }

  // Off-platform local businesses aren't wiped (they're expensive to scrape),
  // but KnownDeal was, so reload committed snapshots and re-derive deals.
  console.log("Loading local business snapshots…");
  for (const city of DISCOVERY_CITIES) {
    const count = await importCitySnapshot(city.key);
    if (count) console.log(`  ${city.key}: ${count} businesses`);
  }

  console.log("\nSeed complete.");
  console.log(`Demo creator login:   demo / ${DEMO_PASSWORD}`);
  console.log(`Scraped creator login: naveini / ${DEMO_PASSWORD}`);
  console.log(`Demo business login:  brand / ${DEMO_PASSWORD}`);
  console.log(`Kingston creator login: ygk / ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect().catch(() => undefined);
    // The embedded OpenCode host holds event-loop handles, so a plain script
    // never exits on its own. Close it best-effort (bounded) and then exit.
    await Promise.race([
      closeOpenCodeHost().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
    process.exit(process.exitCode ?? 0);
  });
