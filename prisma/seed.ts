import { PrismaClient } from "../generated/prisma";
import { hashPassword } from "../src/server/auth/password";
import { closeOpenCodeHost } from "../src/server/opencode/client";
import { importFollowerSnapshots } from "../src/server/connections/tiktok-followers";
import { DISCOVERY_CITIES, importCitySnapshot } from "../src/server/discovery";
import { ensureSeedCovers, loadCreatorSnapshot } from "./creator-snapshot";
// Live scraping is disabled in the seed (the committed JSON snapshot is the only
// source). Uncomment with the block in `scrapeProfiles` to restore the fallback.
// import { scraperService } from "../src/server/scrape";
import type { ScrapeResult } from "../src/lib/json";

const db = new PrismaClient();

const SEED_PASSWORD = "demo1234";

/**
 * A short, credible starting plan. Onboarding is "done" when a creator has a
 * handle *and* a saved plan, so the seeded creator needs one to skip the funnel.
 */
function seedBrandPlan(input: {
  city: string;
  bio: string;
  niche: string[];
}): string {
  const niche = input.niche[0] ?? "lifestyle";
  const city = input.city.split(",")[0]?.trim() || input.city;
  return [
    "**My vertical and community**",
    `- I'm building a ${niche} community around ${city}.`,
    `- The community I'm part of: local ${niche} lovers who want real recommendations.`,
    "",
    "**Where I am now**",
    `- ${input.bio}`,
    "",
    "**Audience**",
    `- I'm talking to people in ${city} looking for honest local picks.`,
    "",
    "**Look and feel**",
    "- Visuals: warm, natural light, real places.",
    "- Voice and tone: friendly and specific.",
    "- Signature format: quick first-person reviews.",
    "",
    "**How I grow**",
    `- Show up consistently for ${niche} spots in ${city}.`,
    "- Collab with local creators and businesses.",
    "",
    "**Community**",
    "- Where it lives: comments and DMs plus a recurring series.",
    '- What keeps people around: answering "where should I go" questions.',
    "",
    "**Local brands I'll say yes and no to**",
    `- Yes: ${niche} spots in ${city} that treat creators well.`,
    "- No: brands I wouldn't recommend to a friend.",
    "",
    "**Next 90 days**",
    `- Goal: land three local ${niche} partnerships.`,
    "- First actions: pitch two spots and post one collab.",
  ].join("\n");
}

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
  return [...new Set(matches.map((tag) => tag.slice(1).toLowerCase()))].slice(
    0,
    8,
  );
}

async function scrapeProfiles() {
  // The committed snapshot (prisma/data/tiktok-creator.naveini.json) is the
  // only source: seeding never hits the TikTok API. Refresh it with
  // `bun scripts/creator-snapshot.ts naveini` (live scrape) or `--from-db`
  // (export prisma/db.sqlite, no credits).
  const snapshot = await loadCreatorSnapshot("naveini");
  if (!snapshot) {
    throw new Error(
      "No valid @naveini snapshot at prisma/data/tiktok-creator.naveini.json — " +
        "refresh it with `bun scripts/creator-snapshot.ts naveini --from-db`.",
    );
  }
  console.log(
    `Loaded @naveini from snapshot — ${snapshot.followerCount ?? "?"} followers · ${
      snapshot.posts?.length ?? 0
    } posts (no scrape)`,
  );
  return snapshot;

  // Live TikTok scraping is intentionally disabled: the seed must be offline.
  // Re-enable this block (and the `scraperService` import) if you ever need the
  // old fallback when the snapshot is missing.
  //
  // console.log("No @naveini snapshot; scraping the live TikTok profile…");
  // console.log("  → TikTok @naveini");
  //
  // const tiktok = await scraperService.tiktok("naveini", {
  //   maxPosts: 10,
  //   onProgress: (update) => {
  //     for (const step of update.steps) {
  //       console.log(`    · ${step.label}`);
  //     }
  //   },
  // });
  //
  // if (tiktok.degraded) {
  //   console.log(`  TikTok: degraded — ${tiktok.note ?? "no data"}`);
  // } else {
  //   console.log(
  //     `  TikTok: ok — ${tiktok.displayName ?? "?"} · ${
  //       tiktok.followerCount ?? "?"
  //     } followers · ${tiktok.posts?.length ?? 0} posts`,
  //   );
  // }
  //
  // return tiktok;
}

async function seedScrapedCreator(tiktok: ScrapeResult, passwordHash: string) {
  const posts = tiktok.posts ?? [];
  const name = tiktok.displayName ?? "Naveen";
  const bio =
    tiktok.bio ?? "UGC creator making short-form content for local brands.";
  const followers = tiktok.followerCount ?? 0;
  const avgViews = tiktok.avgViews ?? 0;
  const city = tiktok.city ?? undefined;
  const niche = deriveNiche(
    `${bio} ${posts.map((post) => post.caption ?? "").join(" ")}`,
  );

  // Every video in the snapshot, newest first (preserve the model's order when
  // timestamps are missing).
  const latestVideos = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => Boolean(post.url))
    .sort((a, b) => {
      const delta =
        postTimestamp(b.post.postedAt) - postTimestamp(a.post.postedAt);
      return delta !== 0 ? delta : a.index - b.index;
    })
    .map(({ post }) => post);

  const user = await db.user.create({
    data: {
      id: seedUserId("naveini"),
      username: "naveini",
      passwordHash,
      name,
      creatorProfile: {
        create: {
          name,
          handleTiktok: "@naveini",
          bio,
          niche: JSON.stringify(niche),
          city,
          brandPlan: seedBrandPlan({ city: city ?? "your city", bio, niche }),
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
                hashtags(post.caption).length ? hashtags(post.caption) : niche,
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
    `  Seeded creator @naveini (${niche.join(", ")}) with ${
      latestVideos.length
    } videos and ${deals} brand deals.`,
  );

  return user;
}

/**
 * Stable id for the seeded creator. Sessions are JWTs holding the user id, so
 * random ids would sign everyone out on every re-seed or shared-DB swap.
 */
function seedUserId(username: string): string {
  return `seed-user-${username}`;
}

async function main() {
  // Seed covers ship as prisma/data/seed-tiktok.zip (public/seed/tiktok is
  // gitignored); extract them first so a fresh clone has working thumbnails.
  await ensureSeedCovers();

  // Load the snapshot first (before clearing) so a slow/failed load still lets
  // us seed.
  const tiktok = await scrapeProfiles();

  console.log("Clearing existing data…");
  await db.pitchView.deleteMany();
  await db.pitch.deleteMany();
  await db.dynamicPortfolio.deleteMany();
  await db.portfolioItem.deleteMany();
  await db.connection.deleteMany();
  await db.knownDeal.deleteMany();
  await db.job.deleteMany();
  await db.creatorProfile.deleteMany();
  await db.session.deleteMany();
  await db.account.deleteMany();
  await db.user.deleteMany();

  const passwordHash = await hashPassword(SEED_PASSWORD);

  console.log("Seeding creator @naveini…");
  await seedScrapedCreator(tiktok, passwordHash);

  // Off-platform local businesses come from the committed snapshots
  // (prisma/data/local-businesses.<city>.json): each city's rows are replaced
  // by exactly what's in its file (ids included), then KnownDeals re-derived.
  // These are real OSM businesses, not platform users.
  console.log("Loading local business snapshots…");
  for (const city of DISCOVERY_CITIES) {
    const count = await importCitySnapshot(city.key);
    if (count) console.log(`  ${city.key}: ${count} businesses`);
  }

  // TikTok followers (warm intros) from prisma/data/tiktok-followers.<handle>.json,
  // written by `pnpm sync:followers`. No network, no credits.
  console.log("Loading TikTok follower snapshots…");
  for (const { handle, count } of await importFollowerSnapshots()) {
    console.log(`  @${handle}: ${count} followers`);
  }

  console.log("\nSeed complete.");
  console.log(`Creator login: naveini / ${SEED_PASSWORD}`);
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
