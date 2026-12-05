/**
 * Cold-pitch pipeline rules shared by the server and the UI. A pitch is a
 * creator's outreach to one local business; the creator sends it themselves
 * (email or TikTok DM) and moves it along by hand, except VIEWED, which the
 * tracked link sets on the first open.
 */

export const PITCH_STATUSES = [
  "DRAFT",
  "SENT",
  "VIEWED",
  "REPLIED",
  "AGREED",
  "POSTED",
  "DONE",
  "DECLINED",
  "NO_RESPONSE",
] as const;
export type PitchStatus = (typeof PITCH_STATUSES)[number];

export const PITCH_OFFERS = ["GIFTED", "PAID", "OPEN"] as const;
export type PitchOffer = (typeof PITCH_OFFERS)[number];

export const PITCH_CHANNELS = ["EMAIL", "PHONE", "TIKTOK"] as const;
export type PitchChannel = (typeof PITCH_CHANNELS)[number];

/** State of the tailored portfolio auto-built for a pitch. */
export const PITCH_PORTFOLIO_STATUSES = [
  "NONE",
  "GENERATING",
  "READY",
  "FAILED",
] as const;
export type PitchPortfolioStatus = (typeof PITCH_PORTFOLIO_STATUSES)[number];

export const STATUS_LABEL: Record<PitchStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  VIEWED: "Viewed",
  REPLIED: "Replied",
  AGREED: "Making content",
  POSTED: "Posted",
  DONE: "Done",
  DECLINED: "Declined",
  NO_RESPONSE: "No response",
};

export const OFFER_LABEL: Record<PitchOffer, string> = {
  GIFTED: "Gifted / trade",
  PAID: "Paid",
  OPEN: "Open to either",
};

export const CHANNEL_LABEL: Record<PitchChannel, string> = {
  EMAIL: "Email",
  PHONE: "Phone",
  TIKTOK: "TikTok DM",
};

/** Statuses waiting on the business (follow-up candidates). */
export const AWAITING_REPLY: PitchStatus[] = ["SENT", "VIEWED"];
/** Pitches that are over, one way or another. */
export const CLOSED: PitchStatus[] = ["DONE", "DECLINED", "NO_RESPONSE"];

/** Days without a reply before we suggest a follow-up / giving up. */
export const FOLLOW_UP_DAYS = 5;
export const STALE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysSince(date: Date | string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(date).getTime()) / DAY_MS));
}

export type PitchNudge =
  | { kind: "follow_up"; days: number; text: string }
  | { kind: "stale"; days: number; text: string }
  | { kind: "deliver"; days: number; text: string }
  | null;

/**
 * What the creator should do next, from how long the pitch has sat in its
 * current status. Recommendations only; nothing changes automatically.
 */
export function pitchNudge(
  status: PitchStatus,
  statusChangedAt: Date | string,
  viewed: boolean,
  now = Date.now(),
): PitchNudge {
  const days = daysSince(statusChangedAt, now);
  if (AWAITING_REPLY.includes(status)) {
    if (days >= STALE_DAYS) {
      return {
        kind: "stale",
        days,
        text: `No reply in ${days} days. Mark it as no response and move on, or try one last follow-up.`,
      };
    }
    if (days >= FOLLOW_UP_DAYS) {
      return {
        kind: "follow_up",
        days,
        text: viewed
          ? `They opened your link but haven't replied in ${days} days. A short follow-up usually works now.`
          : `No reply in ${days} days. Send a short follow-up.`,
      };
    }
  }
  if (status === "AGREED" && days >= 10) {
    return {
      kind: "deliver",
      days,
      text: `You agreed ${days} days ago. Post the video and add the link when it's up.`,
    };
  }
  return null;
}

export function asPitchChannel(value: string): PitchChannel {
  return (PITCH_CHANNELS as readonly string[]).includes(value)
    ? (value as PitchChannel)
    : "EMAIL";
}

export function isPitchStatus(value: string): value is PitchStatus {
  return (PITCH_STATUSES as readonly string[]).includes(value);
}

export function asPitchPortfolioStatus(
  value: string | null | undefined,
): PitchPortfolioStatus {
  return (PITCH_PORTFOLIO_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as PitchPortfolioStatus)
    : "NONE";
}
