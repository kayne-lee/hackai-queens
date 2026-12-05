"use client";

import { useState } from "react";

import { Badge, type BadgeTone } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass, hintClass, labelClass, textareaClass } from "~/components/ui/field";
import {
  daysSince,
  STATUS_LABEL,
  type PitchChannel,
  type PitchStatus,
} from "~/lib/pitch";
import type { RouterOutputs } from "~/trpc/react";
import { api } from "~/trpc/react";

export type Pitch = RouterOutputs["pitch"]["list"]["pitches"][number];

const STATUS_TONE: Record<PitchStatus, BadgeTone> = {
  DRAFT: "snow",
  SENT: "sky",
  VIEWED: "gold",
  REPLIED: "rose",
  AGREED: "rose",
  POSTED: "ink",
  DONE: "ink",
  DECLINED: "snow",
  NO_RESPONSE: "snow",
};

export function PitchStatusBadge({ status }: { status: PitchStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function ago(date: Date | string): string {
  const days = daysSince(date);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/** One line on where the pitch stands, e.g. "Sent 6 days ago · opened 2×". */
export function pitchTimeline(pitch: Pitch): string {
  const parts: string[] = [];
  if (pitch.status === "DRAFT") parts.push(`Drafted ${ago(pitch.createdAt)}`);
  else if (pitch.status === "SENT" || pitch.status === "VIEWED")
    parts.push(`Sent ${ago(pitch.waitingSince)}`);
  else parts.push(`${STATUS_LABEL[pitch.status]} ${ago(pitch.statusChangedAt)}`);
  if (pitch.viewCount > 0 && pitch.lastViewedAt) {
    parts.push(`link opened ${pitch.viewCount}× (last ${ago(pitch.lastViewedAt)})`);
  } else if (pitch.status !== "DRAFT") {
    parts.push("link not opened yet");
  }
  return parts.join(" · ");
}

function tiktokUrl(handle: string | null, businessName: string): string {
  return handle
    ? `https://www.tiktok.com/@${handle.replace(/^@/, "")}`
    : `https://www.tiktok.com/search/user?q=${encodeURIComponent(businessName)}`;
}

/**
 * The creator sends it themselves: email opens their mail app pre-filled;
 * TikTok copies the message and opens the business's profile (DMs can't be
 * pre-filled).
 */
export function SendButtons({
  channel,
  email,
  phone,
  link,
  subject,
  message,
  tiktokHandle,
  businessName,
  label,
}: {
  channel: PitchChannel;
  email: string | null;
  phone?: string | null;
  /** Tracked link, texted after a call. */
  link?: string;
  subject: string | null;
  message: string;
  tiktokHandle: string | null;
  businessName: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      return true;
    } catch {
      return false;
    }
  };

  if (channel === "EMAIL") {
    const mailto = `mailto:${email ?? ""}?subject=${encodeURIComponent(subject ?? "")}&body=${encodeURIComponent(message)}`;
    return (
      <div className="flex flex-wrap gap-2">
        <BrutalButton size="sm" variant="primary" onClick={() => window.open(mailto, "_self")}>
          {label ?? "Open in My Email"}
        </BrutalButton>
        <BrutalButton size="sm" variant="ghost" onClick={() => void copy()}>
          {copied ? "Copied!" : "Copy Text"}
        </BrutalButton>
      </div>
    );
  }
  if (channel === "PHONE") {
    const digits = (phone ?? "").replace(/[^\d+]/g, "");
    const text = `Hi! Thanks for chatting about a video collab. Here are my videos: ${link ?? ""}`;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <BrutalButton size="sm" variant="primary" disabled={!digits} onClick={() => window.open(`tel:${digits}`, "_self")}>
          {phone ? `Call ${phone}` : (label ?? "Call Them")}
        </BrutalButton>
        <BrutalButton
          size="sm"
          variant="ghost"
          disabled={!digits}
          onClick={() => window.open(`sms:${digits}?&body=${encodeURIComponent(text)}`, "_self")}
        >
          Text Them the Link
        </BrutalButton>
        <BrutalButton size="sm" variant="ghost" onClick={() => void copy()}>
          {copied ? "Copied!" : "Copy Script"}
        </BrutalButton>
        {!digits && <span className={hintClass}>Add their phone number first.</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <BrutalButton
        size="sm"
        variant="primary"
        onClick={async () => {
          await copy();
          window.open(tiktokUrl(tiktokHandle, businessName), "_blank", "noopener");
        }}
      >
        {copied ? "Copied! Paste It in Their DMs" : (label ?? "Copy & Open TikTok")}
      </BrutalButton>
      {!tiktokHandle && (
        <span className={hintClass}>We don&apos;t know their TikTok yet, so this opens a search.</span>
      )}
    </div>
  );
}

/** The next moves that make sense from each status. */
const NEXT: Partial<Record<PitchStatus, PitchStatus[]>> = {
  SENT: ["REPLIED", "DECLINED", "NO_RESPONSE"],
  VIEWED: ["REPLIED", "DECLINED", "NO_RESPONSE"],
  REPLIED: ["AGREED", "DECLINED"],
  AGREED: ["POSTED", "DECLINED"],
  POSTED: ["DONE"],
  DECLINED: [],
  NO_RESPONSE: [],
  DONE: [],
};

const NEXT_LABEL: Partial<Record<PitchStatus, string>> = {
  REPLIED: "They Replied",
  AGREED: "We Agreed, Making Content",
  POSTED: "Video Is Posted",
  DONE: "All Done",
  DECLINED: "They Said No",
  NO_RESPONSE: "No Response",
};

/** Buttons to move a sent pitch along; POSTED asks for an optional video URL. */
export function StatusControl({ pitch, onChange }: { pitch: Pitch; onChange?: () => void }) {
  const utils = api.useUtils();
  const [postingUrl, setPostingUrl] = useState<string | null>(null);
  const setStatus = api.pitch.setStatus.useMutation({
    onSuccess: async () => {
      setPostingUrl(null);
      await Promise.all([utils.pitch.invalidate()]);
      onChange?.();
    },
  });
  const next = NEXT[pitch.status] ?? [];

  if (postingUrl !== null) {
    const valid = !postingUrl || /^https?:\/\/\S+$/.test(postingUrl);
    return (
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          setStatus.mutate({ id: pitch.id, status: "POSTED", postedUrl: postingUrl || undefined });
        }}
      >
        <label className={labelClass}>
          Link to the video (optional)
          <input
            className={fieldClass}
            value={postingUrl}
            onChange={(event) => setPostingUrl(event.target.value)}
            placeholder="https://www.tiktok.com/@you/video/…"
            inputMode="url"
          />
          <span className={hintClass}>
            Adding it shows the video on this brand&apos;s page as proof you&apos;ve worked together.
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <BrutalButton type="submit" size="sm" busy={setStatus.isPending} disabled={!valid}>
            Mark as Posted
          </BrutalButton>
          <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setPostingUrl(null)}>
            Cancel
          </BrutalButton>
        </div>
      </form>
    );
  }

  if (next.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((status) => (
        <BrutalButton
          key={status}
          size="sm"
          variant={status === "DECLINED" || status === "NO_RESPONSE" ? "ghost" : "accent"}
          busy={setStatus.isPending && setStatus.variables?.status === status}
          disabled={setStatus.isPending}
          onClick={() =>
            status === "POSTED"
              ? setPostingUrl("")
              : setStatus.mutate({ id: pitch.id, status })
          }
        >
          {NEXT_LABEL[status]}
        </BrutalButton>
      ))}
    </div>
  );
}

/** The recommendation strip + an AI-drafted follow-up the creator sends themselves. */
export function FollowUp({ pitch }: { pitch: Pitch }) {
  const utils = api.useUtils();
  const draft = api.pitch.followUp.useMutation();
  const [text, setText] = useState<string | null>(null);
  const markSent = api.pitch.markSent.useMutation({
    onSuccess: async () => {
      setText(null);
      draft.reset();
      await utils.pitch.invalidate();
    },
  });
  if (!pitch.nudge) return null;

  const message = text ?? draft.data?.message ?? null;
  return (
    <div className="rounded-chunky border-ink bg-royal-gold-800 flex flex-col gap-3 border-2 p-4">
      <p className="text-ink text-sm font-bold">{pitch.nudge.text}</p>
      {pitch.nudge.kind !== "deliver" &&
        (message === null ? (
          <div>
            <BrutalButton
              size="sm"
              variant="accent"
              busy={draft.isPending}
              onClick={() => draft.mutate({ id: pitch.id })}
            >
              {draft.isPending ? "Writing a Follow-Up" : "Draft a Follow-Up"}
            </BrutalButton>
          </div>
        ) : (
          <>
            <textarea
              className={textareaClass}
              rows={5}
              value={message}
              onChange={(event) => setText(event.target.value)}
              aria-label="Follow-up message"
            />
            <SendButtons
              channel={pitch.channel}
              email={pitch.contactEmail}
              phone={pitch.contactPhone}
              link={pitch.link}
              subject={draft.data?.subject ?? pitch.filledSubject}
              message={message}
              tiktokHandle={pitch.tiktokHandle}
              businessName={pitch.businessName}
            />
            <div>
              <BrutalButton
                size="sm"
                variant="ghost"
                busy={markSent.isPending}
                onClick={() => markSent.mutate({ id: pitch.id })}
              >
                I Sent the Follow-Up
              </BrutalButton>
            </div>
          </>
        ))}
    </div>
  );
}
