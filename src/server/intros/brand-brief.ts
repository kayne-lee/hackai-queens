import { z } from "zod";

import { extractJson, parseUgcEvidence } from "~/lib/json";
import { cached, DAY } from "~/server/cache";
import { db } from "~/server/db";
import { getCity } from "~/server/discovery/cities";
import { instagramProfile, tiktokProfileBio } from "~/server/discovery/scrapecreators";
import { runAgentPrompt } from "~/server/opencode/client";
import { fetchPage } from "~/server/pitches/contact";

/**
 * "What is this place?" for a local brand, so a creator knows who they're
 * asking an intro to. The agent reads the brand's own words (website title,
 * description and visible text, Instagram/TikTok bios) and what creators said
 * about it, then writes a two-sentence brief plus what it's known for.
 *
 * Cached 30 days per business. Falls back to category + address when the
 * model or sources are unavailable (that fallback isn't cached).
 */

export type BrandBrief = {
  summary: string;
  knownFor: string[];
  ai: boolean;
};

const BRIEF_TIMEOUT_MS = 45_000;
const MAX_CONCURRENT = 2;

const briefSchema = z.object({
  summary: z.string().min(20).max(400),
  knownFor: z.array(z.string().max(40)).max(4).default([]),
});

// Cards load briefs in parallel; keep the model and the sites calm.
let active = 0;
const queue: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => queue.push(resolve));
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    queue.shift()?.();
  }
}

function textFromHtml(html: string): { title?: string; description?: string; text: string } {
  const meta = (name: string) =>
    new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i").exec(html)?.[1] ??
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["']${name}["']`, "i").exec(html)?.[1];
  const title = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(html)?.[1]?.trim();
  const text = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2500);
  return { title, description: meta("description") ?? meta("og:description"), text };
}

const CATEGORY_LABEL: Record<string, string> = { cafe: "café", dessert: "dessert spot", food: "restaurant" };

function fallbackBrief(business: { name: string; category: string | null; address: string | null; cityKey: string }): BrandBrief {
  const kind = (business.category && CATEGORY_LABEL[business.category]) ?? "local spot";
  const city = getCity(business.cityKey)?.name;
  const where = [business.address, city].filter(Boolean).join(", ");
  return { summary: `${business.name} is a ${kind}${where ? ` at ${where}` : ""}.`, knownFor: [], ai: false };
}

async function sources(business: {
  name: string;
  websiteUrl: string | null;
  igHandle: string | null;
  tiktokHandle: string | null;
  ugcEvidence: string;
}): Promise<string[]> {
  const [site, ig, tiktok] = await Promise.all([
    business.websiteUrl ? fetchPage(business.websiteUrl).catch(() => null) : null,
    business.igHandle ? instagramProfile(business.igHandle).catch(() => null) : null,
    business.tiktokHandle ? tiktokProfileBio(business.tiktokHandle).catch(() => null) : null,
  ]);
  const out: string[] = [];
  if (site) {
    const page = textFromHtml(site.html);
    out.push(
      [
        `Website (${site.url}):`,
        page.title && `Title: ${page.title}`,
        page.description && `Description: ${page.description}`,
        page.text && `Page text: ${page.text}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (ig?.bio || ig?.category) {
    out.push(`Instagram @${ig.username}: ${[ig.category, ig.bio].filter(Boolean).join(" · ")}`);
    const captions = ig.posts.map((p) => p.caption).filter(Boolean).slice(0, 5);
    if (captions.length) out.push(`Their recent Instagram captions:\n${captions.map((c) => `- ${c.replace(/\s+/g, " ").slice(0, 160)}`).join("\n")}`);
  }
  if (tiktok?.bio) out.push(`TikTok @${tiktok.handle} bio: ${tiktok.bio}`);
  const creatorCaptions = parseUgcEvidence(business.ugcEvidence)
    .map((e) => e.caption)
    .filter((c): c is string => Boolean(c))
    .slice(0, 6);
  if (creatorCaptions.length) {
    out.push(`What creators said about them:\n${creatorCaptions.map((c) => `- ${c.replace(/\s+/g, " ").slice(0, 200)}`).join("\n")}`);
  }
  return out;
}

/** Already-written briefs for many brands at once (cache only, no fetching). */
export async function cachedBrandBriefs(localBusinessIds: string[]): Promise<Map<string, BrandBrief>> {
  const found = new Map<string, BrandBrief>();
  const ids = [...new Set(localBusinessIds)];
  if (!ids.length) return found;
  const rows = await db.scrapeCache.findMany({
    where: { key: { in: ids.map((id) => `brand-brief:v1:${id}`) }, expiresAt: { gt: new Date() } },
  });
  for (const row of rows) {
    try {
      found.set(row.key.slice("brand-brief:v1:".length), JSON.parse(row.value) as BrandBrief);
    } catch {
      // ignore corrupt rows
    }
  }
  return found;
}

export async function brandBrief(localBusinessId: string): Promise<BrandBrief | null> {
  const business = await db.localBusiness.findUnique({ where: { id: localBusinessId } });
  if (!business) return null;
  const key = `brand-brief:v1:${business.id}`;

  const hit = await db.scrapeCache.findUnique({ where: { key } }).catch(() => null);
  if (hit && hit.expiresAt.getTime() > Date.now()) {
    try {
      return JSON.parse(hit.value) as BrandBrief;
    } catch {
      // fall through
    }
  }

  const brief = await limited(async (): Promise<BrandBrief> => {
    const found = await sources(business);
    if (!found.length) return fallbackBrief(business);
    const city = getCity(business.cityKey);
    const prompt = `Describe a local business for a content creator who's never been there, using only the sources below.

Business: ${business.name}${business.address ? `, ${business.address}` : ""}${city ? `, ${city.name}, ${city.region}` : ""}
Type: ${business.category ?? "local spot"} (${business.rawCategory ?? "unknown"})

Write:
- "summary": 1-2 plain sentences (under 45 words): what kind of place it is, what they serve or sell, and anything distinctive (vibe, specials, story). No hype words, no emojis, no em dashes.
- "knownFor": 1-3 short tags (1-3 words each) for what they're known for, e.g. "Poutine", "Late-night eats".
Only use facts from the sources. If the sources disagree or are thin, keep it short.

Reply with ONLY JSON: {"summary": string, "knownFor": string[]}

Sources:
${found.join("\n\n")}`;
    try {
      const parsed = extractJson(await runAgentPrompt(prompt, BRIEF_TIMEOUT_MS), briefSchema);
      if (!parsed) return fallbackBrief(business);
      return {
        summary: parsed.summary.trim().replace(/\s*[—–]\s*/g, ", "),
        knownFor: (parsed.knownFor ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 3),
        ai: true,
      };
    } catch {
      return fallbackBrief(business);
    }
  });

  if (brief.ai) {
    await cached(key, 30 * DAY, async () => brief).catch(() => undefined);
  }
  return brief;
}
