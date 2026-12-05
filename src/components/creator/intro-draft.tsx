"use client";

import { useEffect, useRef, useState } from "react";

import { useCopy } from "~/components/creator/copy-button";
import { BrutalButton } from "~/components/ui/brutal-button";
import { textareaClass } from "~/components/ui/field";
import { MarkSpinner } from "~/components/ui/loaders";
import { cn } from "~/lib/utils";

export type IntroDraftData = {
  message: string;
  hooks: string[];
  ai: boolean;
  personHandle: string;
  businessName: string;
  generatedAt: string;
};

type Status = "idle" | "queued" | "running" | "done" | "error";

/**
 * At most 3 drafts write at once across the page (each one is a TikTok read
 * plus a model call); the rest wait their turn.
 */
const MAX_CONCURRENT = 3;
let activeDrafts = 0;
const waiting: (() => void)[] = [];

function acquireSlot(signal: AbortSignal): Promise<boolean> {
  if (activeDrafts < MAX_CONCURRENT) {
    activeDrafts += 1;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const grant = () => {
      signal.removeEventListener("abort", cancel);
      activeDrafts += 1;
      resolve(true);
    };
    const cancel = () => {
      const index = waiting.indexOf(grant);
      if (index >= 0) waiting.splice(index, 1);
      resolve(false);
    };
    waiting.push(grant);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

function releaseSlot() {
  activeDrafts = Math.max(0, activeDrafts - 1);
  waiting.shift()?.();
}

/**
 * A personal warm-intro DM written by the agent. It researches the person's
 * TikTok (bio, latest videos, their video about the brand) and what they have
 * in common with the creator, streaming each step, then writes a draft the
 * creator can edit, copy and send themselves.
 *
 * With `auto` (the default) the draft writes itself once the card scrolls
 * near the viewport, queued 3 at a time, so every intro arrives pre-written.
 */
export function IntroDraft({
  personHandle,
  localBusinessId,
  businessHandle,
  initialDraft,
  onDrafted,
  auto = true,
}: {
  personHandle: string;
  localBusinessId?: string | null;
  businessHandle?: string | null;
  initialDraft?: IntroDraftData | null;
  onDrafted?: () => void;
  /** Write the draft automatically when the card comes into view. */
  auto?: boolean;
}) {
  const handle = personHandle.replace(/^@/, "");
  const [status, setStatus] = useState<Status>(initialDraft ? "done" : "idle");
  const [steps, setSteps] = useState<string[]>([]);
  const [draft, setDraft] = useState<IntroDraftData | null>(
    initialDraft ?? null,
  );
  const [text, setText] = useState(initialDraft?.message ?? "");
  const [error, setError] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const abort = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const started = useRef(Boolean(initialDraft));

  async function run(force: boolean) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    started.current = true;
    setStatus("queued");
    setSteps([]);
    setError(null);
    if (!(await acquireSlot(controller.signal))) return;
    if (controller.signal.aborted) {
      releaseSlot();
      return;
    }
    setStatus("running");
    try {
      const response = await fetch("/api/intros/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          personHandle: handle,
          localBusinessId: localBusinessId ?? undefined,
          businessHandle: businessHandle ?? undefined,
          force,
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body)
        throw new Error("Couldn't start the draft");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as {
            step?: string;
            done?: boolean;
            draft?: IntroDraftData;
            error?: string;
          };
          if (event.step) setSteps((prev) => [...prev, event.step!]);
          if (event.error) throw new Error(event.error);
          if (event.done && event.draft) {
            setDraft(event.draft);
            setText(event.draft.message);
            setStatus("done");
            onDrafted?.();
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : "Couldn't draft the message",
      );
      setStatus("error");
    } finally {
      releaseSlot();
    }
  }

  // Pre-write when the card gets near the viewport.
  useEffect(() => {
    if (!auto || started.current) return;
    const node = root.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || started.current)
          return;
        observer.disconnect();
        void run(false);
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
    // run is stable enough for this one-shot trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  // Stop any in-flight draft when the card unmounts.
  useEffect(() => () => abort.current?.abort(), []);

  if (status === "idle") {
    return (
      <div ref={root}>
        <BrutalButton
          size="sm"
          variant="primary"
          className="w-fit"
          onClick={() => void run(false)}
        >
          Write My Message to @{handle}
        </BrutalButton>
      </div>
    );
  }

  if (status === "queued") {
    return (
      <div ref={root} className="flex flex-col gap-2" aria-live="polite">
        <div className="bg-cool-sky-900 rounded-chunky h-24 w-full animate-pulse" />
        <p className="text-cool-sky-300 text-xs font-bold">
          Your message to @{handle} is next in line…
        </p>
      </div>
    );
  }

  if (status === "running") {
    return (
      <div ref={root} className="flex flex-col gap-2" aria-live="polite">
        <div className="bg-cool-sky-900 rounded-chunky h-24 w-full animate-pulse" />
        <div className="text-ink flex items-center gap-2 text-xs font-bold">
          <MarkSpinner size={18} label="Writing your message" />
          <span>{steps.at(-1) ?? "Getting started"}…</span>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div ref={root} className="flex flex-wrap items-center gap-3">
        <p className="text-rose-kiss-300 text-sm font-bold">{error}</p>
        <BrutalButton size="sm" variant="ghost" onClick={() => void run(false)}>
          Try Again
        </BrutalButton>
      </div>
    );
  }

  return (
    <div ref={root} className="flex flex-1 flex-col gap-3">
      <label
        className="sr-only"
        htmlFor={`intro-${handle}-${localBusinessId ?? businessHandle}`}
      >
        Message to @{handle}
      </label>
      <textarea
        id={`intro-${handle}-${localBusinessId ?? businessHandle}`}
        // Fills the column (so it lines up with the video tile) but never
        // shrinks below the text, so nothing is cut off on phones.
        className={cn(
          textareaClass,
          "field-sizing-content flex-1 resize-none",
          // A sky hard shadow on focus instead of the outline, which drew a
          // second ink border around the box.
          "focus-visible:shadow-[4px_4px_0_var(--color-cool-sky)] focus-visible:outline-none",
        )}
        rows={Math.min(10, Math.max(4, Math.ceil(text.length / 60) + 1))}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {draft && !draft.ai && (
        <p className="text-cool-sky-300 text-xs">
          Simple draft (our writer is offline). Add a personal touch.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <BrutalButton
          size="sm"
          variant="accent"
          onClick={async () => {
            // Copy, then open their profile so the creator can paste it in a DM.
            await copy(text);
            window.open(
              `https://www.tiktok.com/@${handle}`,
              "_blank",
              "noopener",
            );
          }}
        >
          {copied
            ? "Copied, Paste It in Their DMs"
            : "Copy & Open Their TikTok"}
        </BrutalButton>
        <button
          type="button"
          onClick={() => void run(true)}
          className="text-cool-sky-200 hover:text-ink text-sm font-bold underline underline-offset-2"
        >
          Rewrite
        </button>
      </div>
    </div>
  );
}
