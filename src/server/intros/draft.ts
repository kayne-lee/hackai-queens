import { z } from "zod";

import { extractJson, parseStringArray, parseUgcEvidence } from "~/lib/json";
import { db } from "~/server/db";
import { getCity, inferCityFromText, resolveCity, type DiscoveryCity } from "~/server/discovery/cities";
import { tiktokProfileFeed, type TikTokProfileFeed } from "~/server/discovery/scrapecreators";
import { runAgentPrompt } from "~/server/opencode/client";
import { brandBrief } from "~/server/intros/brand-brief";
import { draftCreator } from "~/server/pitches";
import type { DraftCreator } from "~/server/pitches/draft";

/**
 * Agentic warm-intro drafts: a personal DM from the creator to someone in
 * their circle (a TikTok follower or mutual) who already made content for a
 * brand, asking for an intro.
 *
 * The agent researches before it writes, and reports each step:
 *   1. reads the person's TikTok (bio + latest videos; ScrapeCreators, cached)
 *   2. finds their video(s) about the brand (UGC evidence + KnownDeal)
 *   3. finds what the two have in common (city, school, hashtags, niche)
 *   4. writes the message with the model, returning the details it used
 *
 * Drafts are cached per creator + person + brand so reopening is instant;
 * `force` regenerates. If the model is unavailable it falls back to a
 * template built from the same research, so drafting never fails.
 *
 * Creator context comes from `creatorContext()`. Extra onboarding answers
 * (being added separately) belong there so every draft picks them up.
 */

const DRAFT_TIMEOUT_MS = 60_000;
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_VERSION = "v1";

export type IntroStep = { at: number; label: string };

export type IntroDraft = {
  message: string;
  /** Short notes on what the message references, shown under the draft. */
  hooks: string[];
  ai: boolean;
  personHandle: string;
  businessName: string;
  generatedAt: string;
};

const clean = (handle: string) => handle.replace(/^@/, "").trim().toLowerCase();

export function introDraftKey(creatorId: string, personHandle: string, businessKey: string): string {
  return `intro-draft:${CACHE_VERSION}:${creatorId}:${clean(personHandle)}:${businessKey}`;
}

/** Cached drafts for many intros at once (no research, no model). */
export async function cachedIntroDrafts(keys: string[]): Promise<Map<string, IntroDraft>> {
  const found = new Map<string, IntroDraft>();
  if (!keys.length) return found;
  const rows = await db.scrapeCache.findMany({
    where: { key: { in: keys }, expiresAt: { gt: new Date() } },
  });
  for (const row of rows) {
    try {
      found.set(row.key, JSON.parse(row.value) as IntroDraft);
    } catch {
      // ignore corrupt rows
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export type CreatorContext = DraftCreator & { city: DiscoveryCity | null; captions: string[] };

/** Everything we know about the creator. Add new onboarding answers here. */
export async function creatorContext(creatorId: string): Promise<CreatorContext | null> {
  const base = await draftCreator(creatorId);
  if (!base) return null;
  const profile = await db.creatorProfile.findUnique({
    where: { id: creatorId },
    select: {
      city: true,
      portfolioItems: { orderBy: { createdAt: "desc" }, take: 20, select: { title: true, description: true } },
    },
  });
  const captions = (profile?.portfolioItems ?? [])
    .map((item) => [...new Set([item.title, item.description].filter(Boolean))].join(" "))
    .filter(Boolean);
  // No city set? Place them by caption hashtags (#kingstonontario, #queensu…).
  return { ...base, city: resolveCity(profile?.city) ?? inferCityFromText([base.bio, ...captions]), captions };
}

export type BusinessContext = {
  key: string;
  id: string | null;
  /** Agent-written "what is this place" (cached), when we have the business. */
  about?: string;
  name: string;
  category: string | null;
  city: DiscoveryCity | null;
  /** The person's own posts about this business. */
  posts: { url?: string; caption?: string; postedAt?: string; sponsored: boolean }[];
};

export async function businessContext(
  personHandle: string,
  target: { localBusinessId?: string; businessHandle?: string },
): Promise<BusinessContext> {
  const person = clean(personHandle);
  const handle = target.businessHandle ? clean(target.businessHandle) : null;
  const business = target.localBusinessId
    ? await db.localBusiness.findUnique({ where: { id: target.localBusinessId } })
    : handle
      ? await db.localBusiness.findFirst({
          where: { OR: [{ igHandle: { in: [handle, `@${handle}`] } }, { tiktokHandle: { in: [handle, `@${handle}`] } }] },
        })
      : null;

  const handles = [handle, business?.igHandle, business?.tiktokHandle]
    .filter((h): h is string => Boolean(h))
    .flatMap((h) => [clean(h), `@${clean(h)}`]);
  const deals = handles.length
    ? await db.knownDeal.findMany({
        where: { businessHandle: { in: handles }, creatorHandle: { in: [person, `@${person}`] } },
        orderBy: { seenAt: "desc" },
      })
    : [];

  const posts: BusinessContext["posts"] = [];
  const seen = new Set<string>();
  for (const item of parseUgcEvidence(business?.ugcEvidence)) {
    if (clean(item.creatorHandle) !== person) continue;
    const key = item.url ?? item.caption ?? "";
    if (seen.has(key)) continue;
    seen.add(key);
    posts.push({ url: item.url, caption: item.caption, postedAt: item.postedAt, sponsored: item.sponsored });
  }
  for (const deal of deals) {
    const key = deal.postUrl ?? deal.caption ?? "";
    if (seen.has(key)) continue;
    seen.add(key);
    posts.push({ url: deal.postUrl ?? undefined, caption: deal.caption ?? undefined, sponsored: false });
  }

  return {
    key: business?.id ?? handle ?? "unknown",
    id: business?.id ?? null,
    name: business?.name ?? (handle ? `@${handle}` : "the brand"),
    category: business?.category ?? null,
    city: business ? getCity(business.cityKey) : null,
    posts: posts.slice(0, 3),
  };
}

// Tags that say nothing about a person.
const GENERIC_TAGS = new Set([
  "fyp", "foryou", "foryoupage", "fy", "fypシ", "viral", "trending", "tiktok", "explore", "xyzbca",
  "foodtiktok", "food", "foodie", "ugc", "ad", "gifted", "duet", "stitch", "capcut",
]);

function hashtags(texts: string[]): Set<string> {
  const tags = new Set<string>();
  for (const text of texts) {
    for (const match of text.toLowerCase().matchAll(/#([\p{L}\p{N}_]+)/gu)) {
      const tag = match[1];
      if (tag && !GENERIC_TAGS.has(tag)) tags.add(tag);
    }
  }
  return tags;
}

/** Concrete things the creator and the person share, for the model to pick from. */
export function findCommonGround(creator: CreatorContext, feed: TikTokProfileFeed | null, business: BusinessContext): string[] {
  const common: string[] = [];
  const theirText = [feed?.bio ?? "", ...(feed?.videos ?? []).map((v) => v.caption), ...business.posts.map((p) => p.caption ?? "")];
  const theirLower = theirText.join(" ").toLowerCase();

  const city = creator.city ?? business.city;
  if (city) {
    const terms = [...city.localTerms, ...city.hashtags].filter((t) => t.length > 3 && t !== "ontario");
    const hit = terms.find((term) => theirLower.includes(term));
    if (hit) common.push(`Both post about ${city.name} (they mention "${hit}")`);
  }

  const shared = [...hashtags(creator.captions)].filter((tag) => hashtags(theirText).has(tag)).slice(0, 4);
  if (shared.length) common.push(`Shared hashtags: ${shared.map((t) => `#${t}`).join(", ")}`);

  const niche = parseStringArray(creator.niche).filter((n) => theirLower.includes(n.toLowerCase()));
  if (niche.length) common.push(`They also make ${niche.join(" / ")} content`);

  return common;
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

const draftSchema = z.object({
  message: z.string().min(30).max(1500),
  hooks: z.array(z.string().max(140)).max(4).default([]),
});

function firstName(creator: CreatorContext): string {
  return (creator.name ?? creator.username).split(/\s+/)[0] ?? creator.username;
}

/** Put the sign-off on its own line (models often run it into the last sentence or drop it). */
function withSignOff(message: string, name: string): string {
  let body = message.trim().replace(/\s*[\u2014\u2013]\s*/g, ", ");
  const trailing = new RegExp(`\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.?$`, "i");
  body = body.replace(trailing, "").trim();
  return `${body}\n\n${name}`;
}

function personName(feed: TikTokProfileFeed | null, fallback: string): string {
  const nick = feed?.nickname?.trim();
  // Nicknames like "🌸 meg ✨" or a handle echo aren't names; use the first word if it looks like one.
  const word = nick?.split(/\s+/).find((w) => /^\p{L}[\p{L}'-]{1,20}$/u.test(w));
  return word ?? `@${fallback}`;
}

function describePerson(feed: TikTokProfileFeed | null, handle: string, relation: "MUTUAL" | "FOLLOWER"): string {
  const lines = [
    `Handle: @${handle}`,
    feed?.nickname && `Display name: ${feed.nickname}`,
    `How they know the creator: ${relation === "MUTUAL" ? "they follow each other on social media" : "they follow the creator on TikTok (the creator may not follow them back; don't claim you're friends)"}`,
    feed?.bio && `Bio: ${feed.bio.replace(/\s+/g, " ").slice(0, 300)}`,
  ];
  const videos = (feed?.videos ?? []).filter((v) => v.caption.trim()).slice(0, 8);
  if (videos.length) {
    lines.push(
      "Their latest TikToks (newest first):",
      ...videos.map((v) => `- ${v.postedAt ? `${v.postedAt.slice(0, 7)}: ` : ""}"${v.caption.replace(/\s+/g, " ").slice(0, 160)}"`),
    );
  } else {
    lines.push("(Couldn't read their recent videos.)");
  }
  return lines.filter(Boolean).join("\n");
}

function describeCreator(creator: CreatorContext): string {
  const niche = parseStringArray(creator.niche).join(", ");
  return [
    `Name: ${creator.name ?? creator.username}`,
    creator.handleTiktok && `TikTok: @${clean(creator.handleTiktok)}`,
    creator.city && `City: ${creator.city.name}, ${creator.city.region}`,
    niche && `Niche: ${niche}`,
    creator.bio && `Bio: ${creator.bio.slice(0, 300)}`,
    creator.brandPlan && `Where they're taking their content: ${creator.brandPlan.replace(/\s+/g, " ").slice(0, 500)}`,
    creator.captions.length &&
      `Their recent videos: ${creator.captions.slice(0, 6).map((c) => `"${c.replace(/\s+/g, " ").slice(0, 90)}"`).join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function describeBusiness(business: BusinessContext): string {
  return [
    `Name: ${business.name}`,
    business.category && `Type: ${business.category}`,
    business.city && `City: ${business.city.name}`,
    business.about && `About them: ${business.about}`,
    business.posts.length
      ? `The person's content about them:\n${business.posts
          .map((p) => `- ${p.postedAt ? `${p.postedAt.slice(0, 7)}: ` : ""}"${(p.caption ?? "(no caption)").replace(/\s+/g, " ").slice(0, 200)}"`)
          .join("\n")}`
      : "The person has made content for them (details unknown).",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildPrompt(input: {
  creator: CreatorContext;
  feed: TikTokProfileFeed | null;
  person: string;
  relation: "MUTUAL" | "FOLLOWER";
  business: BusinessContext;
  common: string[];
}): string {
  const { creator, feed, person, relation, business, common } = input;
  return `You're helping a UGC creator write a TikTok DM to someone in their circle. That person already made content for a local business. The creator wants to work with the same business and is asking for a warm intro or a pointer to the right contact.

Write it like a real person who actually looked at their page, not a template.

Rules:
- Open with something specific and genuine about THEIR content (one concrete detail from their bio or videos, ideally their video about ${business.name}). Not generic praise.
- If there's real common ground below, use one piece of it naturally. Never invent shared history, events or friendship.
- Don't invent anything about the creator either: no claims they've been to, tried or worked with ${business.name} or anywhere else unless the facts below say so.
- One or two sentences on who the creator is, framed around why it fits ${business.name}.
- The ask: would they be open to introducing the creator, or sharing who they worked with there. Make it easy to say no.
- 60-110 words. Casual DM tone, first person as the creator, at most one emoji, no hashtags, no links, no subject line, no em dashes.
- Never mention follower counts, views, sponsorship/paid status, or that you researched them.
- Address them by first name only if it's clearly a name, otherwise skip the name.
- Sign off with just "${firstName(creator)}".

Also return "hooks": 1-3 short notes (under 12 words each) naming the specific details the message uses, e.g. "Their FryWay review video", "Both post about Kingston". Refer to the person as "they/their" in hooks, never he/she.

Reply with ONLY JSON: {"message": string, "hooks": string[]}

Creator (the sender):
${describeCreator(creator)}

Person (the recipient):
${describePerson(feed, person, relation)}

Business:
${describeBusiness(business)}

Common ground we found:
${common.length ? common.map((c) => `- ${c}`).join("\n") : "- Nothing concrete beyond the business"}`;
}

function fallbackDraft(input: {
  creator: CreatorContext;
  feed: TikTokProfileFeed | null;
  person: string;
  business: BusinessContext;
  common: string[];
}): Pick<IntroDraft, "message" | "hooks"> {
  const { creator, feed, person, business, common } = input;
  const name = personName(feed, person);
  const greeting = name.startsWith("@") ? "Hey!" : `Hey ${name}!`;
  const niche = parseStringArray(creator.niche).slice(0, 2).join(" and ") || "food";
  const where = creator.city?.name ?? business.city?.name;
  const hooks = [`Their ${business.name} video`];
  if (common[0]) hooks.push(common[0]);
  return {
    message: `${greeting} I loved your video about ${business.name}. I'm ${firstName(creator)}, I make ${niche} content${where ? ` in ${where}` : ""} and I'd really like to work with them too. Would you be open to introducing me, or letting me know who you worked with there? Totally fine if not, and thanks either way!\n\n${firstName(creator)}`,
    hooks,
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function draftWarmIntro(input: {
  creatorId: string;
  personHandle: string;
  localBusinessId?: string;
  businessHandle?: string;
  force?: boolean;
  /** Do not read or write the draft cache (used by offline evals). */
  skipCache?: boolean;
  onStep?: (step: IntroStep) => void;
}): Promise<IntroDraft> {
  const step = (label: string) => {
    try {
      input.onStep?.({ at: Date.now(), label });
    } catch {
      // progress is best-effort
    }
  };
  const person = clean(input.personHandle);

  const [creator, business, connection] = await Promise.all([
    creatorContext(input.creatorId),
    businessContext(person, input),
    db.connection.findFirst({
      where: { creatorId: input.creatorId, otherHandle: { in: [person, `@${person}`] } },
      orderBy: { isMutual: "desc" },
    }),
  ]);
  if (!creator) throw new Error("Creator profile not found");

  const key = introDraftKey(input.creatorId, person, business.key);
  if (!input.force && !input.skipCache) {
    const cached = (await cachedIntroDrafts([key])).get(key);
    if (cached) return cached;
  }

  step(`Reading @${person}'s TikTok`);
  let feed: TikTokProfileFeed | null = null;
  try {
    feed = await tiktokProfileFeed(person);
  } catch {
    feed = null;
  }
  step(
    feed?.videos.length
      ? `Read their bio and ${feed.videos.length} latest videos`
      : "Couldn't read their videos, using what we know",
  );

  step(
    business.posts.length
      ? `Looking at their ${business.name} video${business.posts.length > 1 ? "s" : ""}`
      : `Checking how they worked with ${business.name}`,
  );

  if (business.id) {
    step(`Reading up on ${business.name}`);
    const brief = await brandBrief(business.id).catch(() => null);
    if (brief?.ai) business.about = `${brief.summary}${brief.knownFor.length ? ` Known for: ${brief.knownFor.join(", ")}.` : ""}`;
  }

  step("Finding what you have in common");
  const common = findCommonGround(creator, feed, business);
  if (common.length) step(common[0]!);

  step("Writing your message");
  const relation = connection?.isMutual ? "MUTUAL" : "FOLLOWER";
  let draft: Pick<IntroDraft, "message" | "hooks">;
  let ai = false;
  try {
    const text = await runAgentPrompt(
      buildPrompt({ creator, feed, person, relation, business, common }),
      DRAFT_TIMEOUT_MS,
    );
    const parsed = extractJson(text, draftSchema);
    if (!parsed) throw new Error("unparseable draft");
    draft = { message: withSignOff(parsed.message, firstName(creator)), hooks: (parsed.hooks ?? []).map((h) => h.trim()).filter(Boolean).slice(0, 3) };
    ai = true;
  } catch {
    draft = fallbackDraft({ creator, feed, person, business, common });
  }

  const result: IntroDraft = {
    ...draft,
    ai,
    personHandle: person,
    businessName: business.name,
    generatedAt: new Date().toISOString(),
  };
  // Only cache real drafts, so a model outage doesn't pin the template.
  if (ai && !input.skipCache) {
    const value = JSON.stringify(result);
    const expiresAt = new Date(Date.now() + DRAFT_TTL_MS);
    await db.scrapeCache
      .upsert({ where: { key }, update: { value, expiresAt, createdAt: new Date() }, create: { key, value, expiresAt } })
      .catch(() => undefined);
  }
  return result;
}
