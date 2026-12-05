import { z } from "zod";

import {
  extractJson,
  parseStringArray,
  parseUgcEvidence,
} from "~/lib/json";
import { OFFER_LABEL, type PitchChannel, type PitchOffer } from "~/lib/pitch";
import { getCity } from "~/server/discovery/cities";
import { runAgentPrompt } from "~/server/opencode/client";

/**
 * AI-drafted cold pitches and follow-ups. The creator always edits before
 * sending. Messages keep a literal `{link}` placeholder that the app swaps for
 * the pitch's tracked link (per channel) at send time, so switching channel
 * never leaves a stale link in the text. If the model is unavailable we fall
 * back to a plain template; drafting never fails.
 */

export const LINK_PLACEHOLDER = "{link}";

const DRAFT_TIMEOUT_MS = 60_000;

const draftSchema = z.object({
  subject: z.string().max(200).nullish(),
  message: z.string().min(20).max(4000),
});

export type PitchDraft = { subject: string | null; message: string; ai: boolean };

export type DraftCreator = {
  name: string | null;
  username: string;
  handleTiktok: string | null;
  niche: string;
  bio: string | null;
  followerCount: number | null;
  avgViews: number | null;
  brandPlan: string | null;
  videoTitles: string[];
};

export type DraftBusiness = {
  name: string;
  category: string | null;
  cityKey: string;
  ugcEvidence: string;
  ugcCreators: string;
};

const OFFER_LINE: Record<PitchOffer, string> = {
  GIFTED: "a gifted collab: product or a meal in exchange for content",
  PAID: "a paid UGC collab (no price in the message; the rate gets discussed if they reply)",
  OPEN: "open to either a gifted or a paid collab, whichever suits them",
};

function compactNumber(value: number | null): string | null {
  if (!value) return null;
  return value >= 1000 ? `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}K` : String(value);
}

function creatorFacts(creator: DraftCreator): string {
  const niche = parseStringArray(creator.niche).join(", ");
  return [
    `Name: ${creator.name ?? creator.username}`,
    creator.handleTiktok && `TikTok: @${creator.handleTiktok.replace(/^@/, "")}`,
    niche && `Niche: ${niche}`,
    creator.bio && `Bio: ${creator.bio.slice(0, 400)}`,
    compactNumber(creator.followerCount) && `Followers: ${compactNumber(creator.followerCount)}`,
    compactNumber(creator.avgViews) && `Average views: ${compactNumber(creator.avgViews)}`,
    creator.brandPlan && `Brand direction: ${creator.brandPlan.slice(0, 600)}`,
    creator.videoTitles.length &&
      `Recent videos: ${creator.videoTitles.slice(0, 6).map((t) => `"${t.slice(0, 80)}"`).join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function businessFacts(business: DraftBusiness): string {
  const city = getCity(business.cityKey);
  const evidence = parseUgcEvidence(business.ugcEvidence);
  const creators = parseStringArray(business.ugcCreators).slice(0, 3);
  const sponsored = evidence.some((item) => item.sponsored);
  return [
    `Name: ${business.name}`,
    `Type: ${business.category ?? "local food spot"}`,
    city && `City: ${city.name}, ${city.region}`,
    creators.length
      ? `Creators who already posted about them: ${creators.map((h) => `@${h}`).join(", ")}${sponsored ? " (some posts are paid or gifted)" : ""}`
      : "No known creator content about them yet",
  ]
    .filter(Boolean)
    .join("\n");
}

function channelRules(channel: PitchChannel): string {
  if (channel === "EMAIL") {
    return "Channel: email. Include a short subject line (under 60 chars). Body 90-140 words, plain text, sign off with the creator's first name and TikTok handle.";
  }
  if (channel === "PHONE") {
    return "Channel: a phone call. Write the short script the creator says out loud when someone picks up: ask for the owner or whoever handles marketing, then the pitch. 50-80 words of natural spoken English, no subject, no sign-off, no URLs.";
  }
  return "Channel: TikTok DM. No subject. 45-80 words, casual, no sign-off block.";
}

function sharedRules(channel: PitchChannel): string {
  // A call script is spoken, so the link goes in a text after the call.
  const link =
    channel === "PHONE"
      ? `- Do not include ${LINK_PLACEHOLDER} or any URL. End by asking if the creator can text or email them a link to their videos.`
      : `- Put the literal text ${LINK_PLACEHOLDER} exactly once where the creator's portfolio link goes.\n- End with one easy question (e.g. whether they'd be open to it).`;
  return `Rules:
- Sound like a real local creator, not a marketer. No buzzwords, no emojis, no exclamation-mark spam.
- Be specific to this business (what it is, the neighbourhood/city) and to the creator's content.
- If other creators already posted about them, you may mention that the creator saw it, but do not name-drop more than one handle.
${link}
- Never invent numbers, past clients or facts not given below.
Reply with ONLY JSON: {"subject": string | null, "message": string}`;
}

async function runDraft(prompt: string, fallback: PitchDraft, channel: PitchChannel): Promise<PitchDraft> {
  try {
    const text = await runAgentPrompt(prompt, DRAFT_TIMEOUT_MS);
    const parsed = extractJson(text, draftSchema);
    if (!parsed) return fallback;
    let message = parsed.message.trim();
    if (channel === "PHONE") message = message.split(LINK_PLACEHOLDER).join("my portfolio");
    else if (!message.includes(LINK_PLACEHOLDER)) message += `\n\n${LINK_PLACEHOLDER}`;
    return { subject: parsed.subject?.trim() || fallback.subject, message, ai: true };
  } catch {
    return fallback;
  }
}

function firstName(creator: DraftCreator): string {
  return (creator.name ?? creator.username).split(/\s+/)[0] ?? creator.username;
}

function signOff(creator: DraftCreator): string {
  const handle = creator.handleTiktok ? ` (@${creator.handleTiktok.replace(/^@/, "")} on TikTok)` : "";
  return `${firstName(creator)}${handle}`;
}

function fallbackPitch(
  creator: DraftCreator,
  business: DraftBusiness,
  offer: PitchOffer,
  channel: PitchChannel,
): PitchDraft {
  const niche = parseStringArray(creator.niche).slice(0, 2).join(" and ") || "food";
  const city = getCity(business.cityKey)?.name ?? "town";
  const ask =
    offer === "GIFTED"
      ? "I'd love to come in and make a video about you in exchange for a meal or product."
      : offer === "PAID"
        ? "I'd love to make a UGC video for you that you can post or run as an ad."
        : "I'd love to make a video about you, either as a gifted collab or a paid UGC piece, whichever works for you.";
  if (channel === "PHONE") {
    return {
      subject: null,
      message: `Hi, is the owner or whoever handles your social media around? I'm ${firstName(creator)}, a ${niche} creator here in ${city}. ${ask} I've made videos for a few local spots. Could I text you a link to my work so you can have a look?`,
      ai: false,
    };
  }
  if (channel !== "EMAIL") {
    return {
      subject: null,
      message: `Hi ${business.name}! I'm ${firstName(creator)}, a ${niche} creator in ${city}. ${ask} Here's some of my work: ${LINK_PLACEHOLDER}\nWould you be open to it?`,
      ai: false,
    };
  }
  return {
    subject: `Content collab with ${business.name}?`,
    message: `Hi ${business.name} team,\n\nI'm ${firstName(creator)}, a ${niche} creator based in ${city}. ${ask}\n\nYou can see my recent videos here: ${LINK_PLACEHOLDER}\n\nWould you be open to chatting about it?\n\nThanks,\n${signOff(creator)}`,
    ai: false,
  };
}

export async function draftPitch(input: {
  creator: DraftCreator;
  business: DraftBusiness;
  offer: PitchOffer;
  channel: PitchChannel;
}): Promise<PitchDraft> {
  const { creator, business, offer, channel } = input;
  const prompt = `Write a cold outreach message from a UGC creator to a local business they have never talked to.

The creator is offering ${OFFER_LINE[offer]} (${OFFER_LABEL[offer]}).
${channelRules(channel)}

${sharedRules(channel)}

Creator:
${creatorFacts(creator)}

Business:
${businessFacts(business)}`;
  return runDraft(prompt, fallbackPitch(creator, business, offer, channel), channel);
}

export async function draftFollowUp(input: {
  creator: DraftCreator;
  business: DraftBusiness;
  offer: PitchOffer;
  channel: PitchChannel;
  original: string;
  daysSinceSent: number;
}): Promise<PitchDraft> {
  const { creator, business, offer, channel } = input;
  const fallback: PitchDraft = {
    subject: channel === "EMAIL" ? `Following up: content collab with ${business.name}` : null,
    message:
      channel === "PHONE"
        ? `Hi, it's ${firstName(creator)}, the ${business.name} video idea from last week. Just checking whether you had a chance to look at my videos, and if a gifted or paid collab could work for you?`
        : channel === "EMAIL"
        ? `Hi ${business.name} team,\n\nJust following up on my note from last week about making a video for you. Happy to work around whatever suits you. My recent work is here: ${LINK_PLACEHOLDER}\n\nThanks,\n${signOff(creator)}`
        : `Hi again! Just following up on my message about a video collab. No pressure, here's my work if you want a look: ${LINK_PLACEHOLDER}`,
    ai: false,
  };
  const prompt = `Write a short, friendly follow-up to a cold pitch that got no reply after ${input.daysSinceSent} days.
The creator offered ${OFFER_LINE[offer]}.
${channel === "EMAIL" ? "Channel: email. Subject line under 50 chars. Body 40-70 words, sign off with the creator's first name." : channel === "PHONE" ? "Channel: a quick follow-up phone call. Spoken script, 30-50 words, no URLs." : "Channel: TikTok DM. No subject. 20-40 words."}
Don't repeat the whole pitch; one line on the idea, then the ask. Don't guilt-trip; make replying easy.
Never say or hint that you know they opened or viewed the link.

${sharedRules(channel)}

Creator:
${creatorFacts(creator)}

Business:
${businessFacts(business)}

Original message:
${input.original.slice(0, 2000)}`;
  return runDraft(prompt, fallback, channel);
}
