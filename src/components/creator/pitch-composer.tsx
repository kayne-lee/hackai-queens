"use client";

import { useEffect, useState } from "react";

import {
  FollowUp,
  PitchStatusBadge,
  SendButtons,
  StatusControl,
  pitchTimeline,
  type Pitch,
} from "~/components/creator/pitch-ui";
import { IntroDraft } from "~/components/creator/intro-draft";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import {
  fieldClass,
  hintClass,
  labelClass,
  textareaClass,
} from "~/components/ui/field";
import {
  SkeletonCard,
  ThinkingBlocks,
  MarkSpinner,
} from "~/components/ui/loaders";
import {
  CHANNEL_LABEL,
  OFFER_LABEL,
  PITCH_CHANNELS,
  PITCH_OFFERS,
  type PitchChannel,
  type PitchOffer,
} from "~/lib/pitch";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const LINK = "{link}";

function fill(text: string, link: string) {
  return text.split(LINK).join(link);
}

function Chips<T extends string>({
  options,
  labels,
  value,
  onChange,
  disabled,
  label,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-chunky border-ink shadow-brutal-sm focus-visible:outline-rose-kiss-500 border-2 px-3 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50",
            value === option
              ? "bg-cool-sky-500 text-ink"
              : "bg-bright-snow text-ink hover:bg-cool-sky-900",
          )}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}

/** Warm path first: when a mutual already worked with them, ask for an intro. */
function WarmIntro({
  mutuals,
  businessId,
}: {
  mutuals: string[];
  businessId: string;
}) {
  return (
    <div className="rounded-chunky border-ink bg-rose-kiss-800 flex flex-col gap-3 border-2 p-4">
      <p className="text-ink text-sm font-black">
        {mutuals.map((m) => `@${m}`).join(", ")} from your circle already made a
        video for them.
      </p>
      <p className="text-ink text-sm">
        A warm intro from them usually gets a faster yes than a cold message.
        Ask them first.
      </p>
      <IntroDraft
        personHandle={mutuals[0] ?? ""}
        localBusinessId={businessId}
      />
    </div>
  );
}

/** Pick offer + channel (+ email), then draft. */
function StartPitch({
  businessId,
  businessName,
  tiktokHandle,
  secondary,
}: {
  businessId: string;
  businessName: string;
  tiktokHandle: string | null;
  secondary: boolean;
}) {
  const utils = api.useUtils();
  const [open, setOpen] = useState(!secondary);
  const [offer, setOffer] = useState<PitchOffer>("GIFTED");
  const [channel, setChannel] = useState<PitchChannel>("EMAIL");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  // Best channel we can actually use: email → phone → TikTok (→ Google Maps).
  const contact = api.pitch.findContact.useMutation({
    onSuccess: (data) => {
      const first = data.emails[0];
      const number = data.phones[0];
      if (first && !email) setEmail(first.email);
      if (number && !phone) setPhone(number.phone);
      if (!first) {
        if (number) setChannel("PHONE");
        else if (tiktokHandle) setChannel("TIKTOK");
      }
    },
  });
  const create = api.pitch.create.useMutation({
    onSuccess: async () => {
      await utils.pitch.invalidate();
    },
  });

  // Look the email up as soon as the form opens; it's cached server-side.
  const { mutate: lookUp, status: lookupStatus } = contact;
  useEffect(() => {
    if (open && lookupStatus === "idle")
      lookUp({ localBusinessId: businessId });
  }, [open, lookupStatus, lookUp, businessId]);

  if (!open) {
    return (
      <div>
        <BrutalButton size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Pitch Them Directly Instead
        </BrutalButton>
      </div>
    );
  }

  if (create.isPending) {
    return (
      <ThinkingBlocks
        label="Drafting your pitch"
        caption={`Writing your pitch to ${businessName}`}
        className="py-8"
      />
    );
  }

  const emailValid = /^\S+@\S+\.\S+$/.test(email);
  const phoneValid = phone.replace(/\D/g, "").length >= 7;
  const canDraft =
    channel === "TIKTOK" || (channel === "EMAIL" ? emailValid : phoneValid);
  const found = contact.data?.emails ?? [];
  const phones = contact.data?.phones ?? [];
  const nothingFound = contact.isSuccess && !found.length && !phones.length;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canDraft) return;
        create.mutate({
          localBusinessId: businessId,
          offer,
          channel,
          contactEmail: emailValid ? email : undefined,
          contactPhone: phoneValid ? phone : undefined,
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <span className="text-ink text-sm font-bold">
          What are you offering?
        </span>
        <Chips
          options={PITCH_OFFERS}
          labels={OFFER_LABEL}
          value={offer}
          onChange={setOffer}
          label="Offer"
        />
        <span className={hintClass}>
          Food spots often start with a gifted collab. Paid pitches leave the
          rate for when they reply.
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-ink text-sm font-bold">
          How will you reach them?
        </span>
        <Chips
          options={PITCH_CHANNELS}
          labels={CHANNEL_LABEL}
          value={channel}
          onChange={setChannel}
          label="Channel"
        />
      </div>

      {channel === "EMAIL" && (
        <label className={labelClass}>
          Their email
          <input
            className={fieldClass}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={
              contact.isPending
                ? "Looking for their email"
                : "hello@business.com"
            }
          />
          <span className={hintClass}>
            {contact.isPending
              ? "Checking their website, TikTok bio and Google."
              : found.length > 0
                ? `Found on their ${found[0]!.source}. Double-check it before sending.`
                : contact.isSuccess
                  ? phones.length > 0
                    ? "We couldn't find an email, but we have their phone number. Switch to Phone, or paste an email you found."
                    : "We couldn't find an email. Paste one you found, or switch to another channel."
                  : null}
          </span>
          {found.length > 1 && (
            <span className="flex flex-wrap gap-2">
              {found.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => setEmail(item.email)}
                  className={cn(
                    "border-ink rounded-lg border-2 px-2 py-0.5 text-xs font-bold",
                    item.email === email ? "bg-cool-sky-500" : "bg-bright-snow",
                  )}
                >
                  {item.email}
                </button>
              ))}
            </span>
          )}
        </label>
      )}

      {channel === "PHONE" && (
        <label className={labelClass}>
          Their phone number
          <input
            className={fieldClass}
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder={
              contact.isPending ? "Looking for their number" : "(613) 555-0134"
            }
          />
          <span className={hintClass}>
            {contact.isPending
              ? "Checking OpenStreetMap, their website and Google."
              : phones[0]
                ? `Found via ${phones[0].source === "osm" ? "OpenStreetMap" : `their ${phones[0].source}`}. We'll write you a short call script, and you can text them your link after.`
                : contact.isSuccess
                  ? "We couldn't find a number. Look them up on Google Maps below."
                  : null}
          </span>
        </label>
      )}

      {nothingFound && contact.data && (
        <div className="rounded-chunky border-ink bg-bright-snow flex flex-wrap items-center gap-3 border-2 p-3">
          <span className="text-ink text-sm font-bold">
            We couldn&apos;t find their contact details online. Google Maps
            almost always lists a phone number.
          </span>
          <BrutalButton size="sm" variant="ghost" href={contact.data.mapsUrl}>
            Find Them on Google Maps
          </BrutalButton>
        </div>
      )}

      {create.error && (
        <p className="text-rose-kiss-300 text-sm font-bold">
          {create.error.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <BrutalButton type="submit" disabled={!canDraft}>
          Draft My Pitch
        </BrutalButton>
        {secondary && (
          <BrutalButton
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
          >
            Cancel
          </BrutalButton>
        )}
      </div>
    </form>
  );
}

/** The tailored portfolio the tracked {link} lands on, and its build state. */
function PitchPortfolio({ pitch }: { pitch: Pitch }) {
  const utils = api.useUtils();
  const generate = api.pitch.generatePortfolio.useMutation({
    onSuccess: async () => {
      await utils.pitch.invalidate();
    },
  });
  // Poll the job's progress while the agent is choosing clips + building.
  const progress = api.pitch.portfolioProgress.useQuery(
    { id: pitch.id },
    {
      enabled: pitch.portfolioStatus === "GENERATING",
      refetchInterval: 1200,
    },
  );
  const steps = (progress.data?.steps ?? []).map((step) => step.label);

  if (pitch.portfolioStatus === "GENERATING") {
    return (
      <div
        className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-2 border-2 p-3"
        aria-live="polite"
      >
        <div className="text-ink flex items-center gap-3 text-sm font-black">
          <MarkSpinner size={22} label="Building your portfolio" />
          <span>{steps.at(-1) ?? "Getting started"}</span>
        </div>
        {steps.length > 1 && (
          <ol className="text-cool-sky-200 flex flex-col gap-1 pl-9 text-xs">
            {steps.slice(0, -1).map((step, index) => (
              <li key={index}>✓ {step}</li>
            ))}
          </ol>
        )}
        <span className={hintClass}>
          Your link will open it once it&apos;s ready. You can edit it any time.
        </span>
      </div>
    );
  }

  if (pitch.portfolioStatus === "READY" && pitch.portfolioId) {
    return (
      <div className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-2 border-2 p-3">
        <span className="text-ink text-sm font-black">
          Your link opens a portfolio tailored to {pitch.businessName}
        </span>
        <span className={hintClass}>
          Change the videos, text or style any time — the link stays the same.
        </span>
        <div className="flex flex-wrap gap-2">
          <BrutalButton
            size="sm"
            href={`/creator/portfolios/${pitch.portfolioId}`}
          >
            Edit Portfolio
          </BrutalButton>
          {pitch.portfolioUrl && (
            <BrutalButton
              size="sm"
              variant="ghost"
              href={pitch.portfolioUrl}
              target="_blank"
            >
              Preview
            </BrutalButton>
          )}
          <BrutalButton
            size="sm"
            variant="ghost"
            busy={generate.isPending}
            onClick={() => generate.mutate({ id: pitch.id })}
          >
            Regenerate
          </BrutalButton>
        </div>
      </div>
    );
  }

  const failed = pitch.portfolioStatus === "FAILED";
  return (
    <div className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-2 border-2 p-3">
      <span className="text-ink text-sm font-bold">
        {failed
          ? "We couldn't build your tailored portfolio automatically."
          : "Build a portfolio tailored to this brand."}
      </span>
      <span className={hintClass}>
        Your <code>{LINK}</code> opens it, so they see work that fits them.
      </span>
      <div>
        <BrutalButton
          size="sm"
          busy={generate.isPending}
          onClick={() => generate.mutate({ id: pitch.id })}
        >
          {failed ? "Retry" : "Build It"}
        </BrutalButton>
      </div>
    </div>
  );
}

/** Edit + send a drafted pitch. */
function DraftEditor({ pitch }: { pitch: Pitch }) {
  const utils = api.useUtils();
  const [subject, setSubject] = useState(pitch.subject ?? "");
  const [message, setMessage] = useState(pitch.message);
  const [email, setEmail] = useState(pitch.contactEmail ?? "");
  const [phone, setPhone] = useState(pitch.contactPhone ?? "");

  // Re-drafting replaces the text (and may fill in a contact) from the server.
  useEffect(() => {
    setSubject(pitch.subject ?? "");
    setMessage(pitch.message);
  }, [pitch.subject, pitch.message]);
  useEffect(() => {
    setEmail((value) => value || (pitch.contactEmail ?? ""));
    setPhone((value) => value || (pitch.contactPhone ?? ""));
  }, [pitch.contactEmail, pitch.contactPhone]);

  const invalidate = () => utils.pitch.invalidate();
  const update = api.pitch.update.useMutation({ onSuccess: invalidate });
  const redraft = api.pitch.redraft.useMutation({ onSuccess: invalidate });
  const markSent = api.pitch.markSent.useMutation({ onSuccess: invalidate });
  const remove = api.pitch.remove.useMutation({ onSuccess: invalidate });

  const dirty =
    subject !== (pitch.subject ?? "") ||
    message !== pitch.message ||
    email !== (pitch.contactEmail ?? "") ||
    phone !== (pitch.contactPhone ?? "");
  const emailValid = /^\S+@\S+\.\S+$/.test(email);
  const phoneValid = phone.replace(/\D/g, "").length >= 7;
  const save = () =>
    update.mutateAsync({
      id: pitch.id,
      subject: pitch.channel === "EMAIL" ? subject || null : null,
      message,
      contactEmail: emailValid ? email : null,
      contactPhone: phoneValid ? phone : null,
    });

  if (redraft.isPending) {
    return (
      <ThinkingBlocks
        label="Re-drafting"
        caption="Writing a fresh draft"
        className="py-8"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink text-sm font-bold">Offer</span>
        <Chips
          options={PITCH_OFFERS}
          labels={OFFER_LABEL}
          value={pitch.offer as PitchOffer}
          onChange={(offer) => redraft.mutate({ id: pitch.id, offer })}
          label="Offer"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink text-sm font-bold">Channel</span>
        <Chips
          options={PITCH_CHANNELS}
          labels={CHANNEL_LABEL}
          value={pitch.channel}
          onChange={(channel) => redraft.mutate({ id: pitch.id, channel })}
          label="Channel"
        />
      </div>
      <p className={hintClass}>
        Changing the offer or channel re-drafts the message.
      </p>

      {pitch.channel === "EMAIL" && (
        <>
          <label className={labelClass}>
            To
            <input
              className={fieldClass}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Subject
            <input
              className={fieldClass}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>
        </>
      )}
      {pitch.channel === "PHONE" && (
        <label className={labelClass}>
          Their phone number
          <input
            className={fieldClass}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <span className={hintClass}>
            Below is your call script. After the call, text them your link.
          </span>
        </label>
      )}
      <label className={labelClass}>
        {pitch.channel === "PHONE" ? "Call script" : "Message"}
        <textarea
          className={textareaClass}
          rows={
            pitch.channel === "TIKTOK" || pitch.channel === "PHONE" ? 6 : 11
          }
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        {pitch.channel !== "PHONE" && (
          <span className={hintClass}>
            <code>{LINK}</code> becomes your tracked link, so you can see when
            they open it.
          </span>
        )}
      </label>

      <PitchPortfolio pitch={pitch} />

      <div className="flex flex-col gap-3">
        <SendButtons
          channel={pitch.channel}
          email={emailValid ? email : null}
          phone={phoneValid ? phone : null}
          link={pitch.link}
          subject={fill(subject, pitch.link) || null}
          message={fill(message, pitch.link)}
          tiktokHandle={pitch.tiktokHandle}
          businessName={pitch.businessName}
        />
        <div className="flex flex-wrap gap-2">
          <BrutalButton
            size="sm"
            variant="accent"
            busy={markSent.isPending}
            onClick={async () => {
              if (dirty) await save();
              markSent.mutate({ id: pitch.id });
            }}
          >
            {pitch.channel === "PHONE" ? "I Called Them" : "I Sent It"}
          </BrutalButton>
          <BrutalButton
            size="sm"
            variant="ghost"
            disabled={!dirty}
            busy={update.isPending}
            onClick={() => void save()}
          >
            Save Draft
          </BrutalButton>
          <BrutalButton
            size="sm"
            variant="ghost"
            onClick={() => redraft.mutate({ id: pitch.id })}
          >
            Re-Draft
          </BrutalButton>
          <BrutalButton
            size="sm"
            variant="ghost"
            busy={remove.isPending}
            onClick={() => {
              if (window.confirm("Delete this draft?"))
                remove.mutate({ id: pitch.id });
            }}
          >
            Delete
          </BrutalButton>
        </div>
      </div>
    </div>
  );
}

/** A sent pitch: where it stands, what to do next. */
function SentPitch({ pitch }: { pitch: Pitch }) {
  const [showMessage, setShowMessage] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-cool-sky-200 text-sm font-bold">
        {pitchTimeline(pitch)}
      </p>
      <PitchPortfolio pitch={pitch} />
      <FollowUp pitch={pitch} />
      <StatusControl pitch={pitch} />
      {pitch.postedUrl && (
        <BrutalButton href={pitch.postedUrl} size="sm" variant="ghost">
          Your Video
        </BrutalButton>
      )}
      <div>
        <button
          type="button"
          className="text-ink text-sm font-bold underline"
          onClick={() => setShowMessage((v) => !v)}
        >
          {showMessage ? "Hide What You Sent" : "Show What You Sent"}
        </button>
        {showMessage && (
          <pre className="rounded-chunky border-ink bg-bright-snow text-ink mt-2 border-2 p-3 text-sm whitespace-pre-wrap">
            {pitch.filledSubject ? `${pitch.filledSubject}\n\n` : ""}
            {pitch.filledMessage}
          </pre>
        )}
      </div>
    </div>
  );
}

/**
 * The cold-pitch panel on a local brand's page. Nudges a warm intro first
 * when a mutual already worked with them, warns when we found no UGC history,
 * then walks the creator from offer → draft → send → status.
 */
export function PitchComposer({
  businessId,
  businessName,
  tiktokHandle,
}: {
  businessId: string;
  businessName: string;
  tiktokHandle: string | null;
}) {
  const query = api.pitch.forBusiness.useQuery(
    { localBusinessId: businessId },
    {
      // Poll while the tailored portfolio is being built in the background.
      refetchInterval: (q) =>
        q.state.data?.pitch?.portfolioStatus === "GENERATING" ? 1500 : false,
    },
  );

  return (
    <Card className="flex flex-col gap-5 p-6" id="pitch">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-ink text-xl font-black">Pitch {businessName}</h2>
        {query.data?.pitch && (
          <PitchStatusBadge status={query.data.pitch.status} />
        )}
      </div>

      {query.isLoading || !query.data ? (
        <SkeletonCard />
      ) : (
        <>
          {!query.data.hasUgcHistory && !query.data.pitch && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="snow">No UGC history found</Badge>
              <span className={hintClass}>
                We haven&apos;t seen them work with creators yet, so expect a
                lower reply rate.
              </span>
            </div>
          )}

          {query.data.pitch ? (
            query.data.pitch.status === "DRAFT" ? (
              <DraftEditor pitch={query.data.pitch} />
            ) : (
              <SentPitch pitch={query.data.pitch} />
            )
          ) : (
            <>
              {query.data.introMessage && (
                <WarmIntro
                  mutuals={query.data.mutuals}
                  businessId={businessId}
                />
              )}
              <StartPitch
                businessId={businessId}
                businessName={businessName}
                tiktokHandle={tiktokHandle}
                secondary={Boolean(query.data.introMessage)}
              />
            </>
          )}
        </>
      )}
    </Card>
  );
}
