import { randomBytes } from "node:crypto";

import { env } from "~/env";
import { parseStringArray } from "~/lib/json";
import {
  asPitchChannel,
  asPitchPortfolioStatus,
  AWAITING_REPLY,
  isPitchStatus,
  pitchNudge,
  type PitchChannel,
  type PitchStatus,
} from "~/lib/pitch";
import { db } from "~/server/db";
import { LINK_PLACEHOLDER, type DraftCreator } from "~/server/pitches/draft";

/** Short unguessable token for the tracked link (/r/<token>). */
export function newPitchToken(): string {
  return randomBytes(9).toString("base64url");
}

function siteOrigin(): string {
  return (env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** The tracked link for one channel, e.g. https://…/r/abc?via=email. */
export function trackedLink(token: string, channel: PitchChannel): string {
  return `${siteOrigin()}/r/${token}?via=${channel.toLowerCase()}`;
}

export function fillLink(
  text: string,
  token: string,
  channel: PitchChannel,
): string {
  return text.split(LINK_PLACEHOLDER).join(trackedLink(token, channel));
}

/** When the clock for "waiting on the business" started. */
export function waitingSince(pitch: {
  status: string;
  sentAt: Date | null;
  statusChangedAt: Date;
}): Date {
  return AWAITING_REPLY.includes(pitch.status as PitchStatus)
    ? (pitch.sentAt ?? pitch.statusChangedAt)
    : pitch.statusChangedAt;
}

/** Creator fields the drafting prompt needs. */
export async function draftCreator(
  creatorId: string,
): Promise<DraftCreator | null> {
  const creator = await db.creatorProfile.findUnique({
    where: { id: creatorId },
    include: {
      user: { select: { username: true } },
      portfolioItems: {
        where: { type: "VIDEO" },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { title: true },
      },
    },
  });
  if (!creator) return null;
  return {
    name: creator.name,
    username: creator.user.username,
    handleTiktok: creator.handleTiktok,
    niche: creator.niche,
    bio: creator.bio,
    followerCount: creator.followerCount,
    avgViews: creator.avgViews,
    brandPlan: creator.brandPlan,
    videoTitles: creator.portfolioItems
      .map((item) => item.title)
      .filter((t): t is string => Boolean(t)),
  };
}

/** Creator's mutuals who already made content for this business. */
export function mutualsFor(
  connections: { otherHandle: string }[],
  ugcCreators: string,
): string[] {
  const clean = (value: string) => value.toLowerCase().replace(/^@/, "").trim();
  const mine = new Set(connections.map((c) => clean(c.otherHandle)));
  return parseStringArray(ugcCreators).filter((handle) =>
    mine.has(clean(handle)),
  );
}

/**
 * Where the tracked link lands. `linkUrl` is the hook for tailored
 * portfolios (not built yet); until then it's the creator's latest published
 * portfolio, else their TikTok profile.
 */
export async function pitchDestination(pitch: {
  creatorId: string;
  linkUrl: string | null;
}): Promise<string> {
  if (pitch.linkUrl) return pitch.linkUrl;
  const creator = await db.creatorProfile.findUnique({
    where: { id: pitch.creatorId },
    select: {
      handleTiktok: true,
      dynamicPortfolios: {
        where: { published: true },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { slug: true },
      },
    },
  });
  const slug = creator?.dynamicPortfolios[0]?.slug;
  if (slug) return `/p/${slug}`;
  if (creator?.handleTiktok)
    return `https://www.tiktok.com/@${creator.handleTiktok.replace(/^@/, "")}`;
  return "/";
}

// Email security scanners and link-preview bots fetch links before a human
// does; don't count those as views.
const BOT_UA =
  /bot|crawl|spider|preview|facebookexternalhit|slack|discord|whatsapp|telegram|skype|curl|wget|python|headless|proofpoint|mimecast|barracuda|safelinks/i;

/** Record one open of a pitch's tracked link. Never throws. */
export async function recordPitchView(input: {
  token: string;
  via: string | null;
  userAgent: string | null;
  viewerCreatorId: string | null;
}): Promise<string> {
  const pitch = await db.pitch
    .findUnique({ where: { token: input.token } })
    .catch(() => null);
  if (!pitch) return "/";
  const destination = await pitchDestination(pitch).catch(() => "/");

  const isOwner = input.viewerCreatorId === pitch.creatorId;
  const isBot = !input.userAgent || BOT_UA.test(input.userAgent);
  if (!isOwner && !isBot) {
    try {
      await db.pitchView.create({
        data: { pitchId: pitch.id, via: input.via?.slice(0, 20) ?? null },
      });
      // First real open moves a sent pitch to VIEWED (later statuses stay put).
      if (pitch.status === "SENT") {
        await db.pitch.update({
          where: { id: pitch.id },
          data: { status: "VIEWED", statusChangedAt: new Date() },
        });
      }
    } catch {
      // tracking is best-effort
    }
  }
  return destination;
}

/** A pitch row as the UI sees it. */
export function presentPitch(
  pitch: {
    id: string;
    localBusinessId: string;
    businessName: string;
    offer: string;
    channel: string;
    contactEmail: string | null;
    contactPhone: string | null;
    subject: string | null;
    message: string;
    status: string;
    statusChangedAt: Date;
    sentAt: Date | null;
    postedUrl: string | null;
    token: string;
    linkUrl: string | null;
    portfolioId: string | null;
    portfolioStatus: string;
    createdAt: Date;
    views: { via: string | null; createdAt: Date }[];
  },
  business?: {
    category: string | null;
    address: string | null;
    tiktokHandle: string | null;
  } | null,
) {
  const status: PitchStatus = isPitchStatus(pitch.status)
    ? pitch.status
    : "DRAFT";
  const channel = asPitchChannel(pitch.channel);
  const views = [...pitch.views].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const since = waitingSince(pitch);
  return {
    id: pitch.id,
    localBusinessId: pitch.localBusinessId,
    businessName: pitch.businessName,
    category: business?.category ?? null,
    address: business?.address ?? null,
    tiktokHandle: business?.tiktokHandle ?? null,
    offer: pitch.offer,
    channel,
    contactEmail: pitch.contactEmail,
    contactPhone: pitch.contactPhone,
    subject: pitch.subject,
    message: pitch.message,
    status,
    statusChangedAt: pitch.statusChangedAt,
    sentAt: pitch.sentAt,
    waitingSince: since,
    postedUrl: pitch.postedUrl,
    createdAt: pitch.createdAt,
    link: trackedLink(pitch.token, channel),
    /** Message/subject with {link} swapped for this channel's tracked link. */
    filledMessage: fillLink(pitch.message, pitch.token, channel),
    filledSubject: pitch.subject
      ? fillLink(pitch.subject, pitch.token, channel)
      : null,
    /** Where the tracked link actually lands (the tailored portfolio). */
    portfolioId: pitch.portfolioId,
    portfolioStatus: asPitchPortfolioStatus(pitch.portfolioStatus),
    portfolioUrl: pitch.linkUrl,
    viewCount: views.length,
    lastViewedAt: views[0]?.createdAt ?? null,
    nudge: pitchNudge(status, since, views.length > 0),
  };
}

export type PresentedPitch = ReturnType<typeof presentPitch>;
