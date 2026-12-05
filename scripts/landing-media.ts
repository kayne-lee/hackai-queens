/**
 * Refresh the landing page's real TikTok media (the demo creator @naveini,
 * who agreed to appear on the marketing page).
 *
 *   bun scripts/landing-media.ts [handle]
 *
 * Uses the same ScrapeCreators client as onboarding, then copies the covers
 * and avatar into `public/landing/tiktok/` as web-sized JPEGs and writes
 * `src/components/landing/tiktok-media.json`. Both are committed, so the
 * landing page never depends on runtime uploads or expiring CDN URLs.
 * Needs SCRAPECREATORS_API_KEY, plus ImageMagick (`magick`) or macOS `sips`.
 */
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { fetchTikTokProfileVideos } from "~/server/scrape/tiktok-api";

const run = promisify(execFile);
const handle = (process.argv[2] ?? "naveini").replace(/^@/, "");
const key = process.env.SCRAPECREATORS_API_KEY;
const OUT_DIR = path.join(process.cwd(), "public/landing/tiktok");
const MANIFEST = path.join(
  process.cwd(),
  "src/components/landing/tiktok-media.json",
);
/**
 * Enough distinct covers that no two landing mocks repeat: the hero/import
 * screens use the first 9 and the "One portfolio per brand" deck gives each
 * of its 10 cards its own 3 (see `DECK_START` in portfolio-deck.tsx).
 */
const KEEP = 40;
/** The first cover fills the hero phone; the rest only show as small tiles. */
const HERO_WIDTH = 540;
const TILE_WIDTH = 360;

/** Resize to `width` and save as JPEG: ImageMagick, else macOS `sips`. */
async function toWebJpeg(src: string, dest: string, width: number) {
  try {
    await run("magick", [
      src,
      "-auto-orient",
      "-resize",
      `${width}x>`,
      "-strip",
      "-quality",
      "80",
      dest,
    ]);
  } catch {
    await run("sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "80",
      "--resampleWidth",
      String(width),
      src,
      "--out",
      dest,
    ]);
  }
}

async function fetchAvatar(): Promise<string | null> {
  try {
    const url = new URL("https://api.scrapecreators.com/v1/tiktok/profile");
    url.searchParams.set("handle", handle);
    const res = await fetch(url, { headers: { "x-api-key": key! } });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      user?: { avatarLarger?: string; avatarMedium?: string };
    };
    const remote = json.user?.avatarLarger ?? json.user?.avatarMedium;
    if (!remote) return null;
    const img = await fetch(remote);
    if (!img.ok) return null;
    const tmp = path.join(OUT_DIR, "avatar-src");
    await writeFile(tmp, Buffer.from(await img.arrayBuffer()));
    await toWebJpeg(tmp, path.join(OUT_DIR, "avatar.jpg"), 240);
    await rm(tmp);
    return "/landing/tiktok/avatar.jpg";
  } catch {
    return null;
  }
}

async function main() {
  if (!key) throw new Error("SCRAPECREATORS_API_KEY is not set.");
  const result = await fetchTikTokProfileVideos(handle, key, {
    maxPosts: KEEP + 10,
  });
  if (result.degraded || !result.posts?.length) {
    throw new Error(`Scrape degraded: ${result.note ?? "no posts"}`);
  }

  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const posts: {
    src: string;
    caption: string;
    views: number | null;
    likes: number | null;
  }[] = [];
  for (const post of result.posts) {
    if (posts.length >= KEEP) break;
    // Covers land in public/uploads via the scraper; skip remote fallbacks.
    if (!post.thumbnail?.startsWith("/uploads/")) continue;
    const file = `cover-${posts.length + 1}.jpg`;
    await toWebJpeg(
      path.join(process.cwd(), "public", post.thumbnail),
      path.join(OUT_DIR, file),
      posts.length === 0 ? HERO_WIDTH : TILE_WIDTH,
    );
    posts.push({
      src: `/landing/tiktok/${file}`,
      caption: post.caption?.split("\n")[0]?.slice(0, 90) ?? "",
      views: post.views ?? null,
      likes: post.likes ?? null,
    });
  }

  const manifest = {
    handle: `@${handle}`,
    name: result.displayName ?? handle,
    followers: result.followerCount ?? null,
    avatar: await fetchAvatar(),
    posts,
  };
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `Saved ${posts.length} covers${manifest.avatar ? " + avatar" : ""} for ${manifest.handle}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
