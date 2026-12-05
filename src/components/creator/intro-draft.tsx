"use client";

import { useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { textareaClass } from "~/components/ui/field";
import { MarkSpinner } from "~/components/ui/loaders";

export type IntroDraftData = {
  message: string;
  hooks: string[];
  ai: boolean;
  personHandle: string;
  businessName: string;
  generatedAt: string;
};

type Status = "idle" | "running" | "done" | "error";

/**
 * A personal warm-intro DM written by the agent. It researches the person's
 * TikTok (bio, latest videos, their video about the brand) and what they have
 * in common with the creator, streaming each step, then writes a draft the
 * creator can edit, copy and send themselves.
 */
export function IntroDraft({
  personHandle,
  localBusinessId,
  businessHandle,
  initialDraft,
  onDrafted,
}: {
  personHandle: string;
  localBusinessId?: string | null;
  businessHandle?: string | null;
  initialDraft?: IntroDraftData | null;
  onDrafted?: () => void;
}) {
  const handle = personHandle.replace(/^@/, "");
  const [status, setStatus] = useState<Status>(initialDraft ? "done" : "idle");
  const [steps, setSteps] = useState<string[]>([]);
  const [draft, setDraft] = useState<IntroDraftData | null>(
    initialDraft ?? null,
  );
  const [text, setText] = useState(initialDraft?.message ?? "");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  async function run(force: boolean) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus("running");
    setSteps([]);
    setError(null);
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
    }
  }

  if (status === "idle") {
    return (
      <div className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-3 border-2 border-dashed p-4">
        <p className="text-cool-sky-200 text-sm">
          We&apos;ll read @{handle}&apos;s TikTok, find what you two have in
          common and write a personal message for you to send.
        </p>
        <BrutalButton
          size="sm"
          variant="primary"
          className="w-fit"
          onClick={() => void run(false)}
        >
          Write a Personal Message
        </BrutalButton>
      </div>
    );
  }

  if (status === "running") {
    return (
      <div
        className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-2 border-2 p-4"
        aria-live="polite"
      >
        <div className="text-ink flex items-center gap-3 text-sm font-black">
          <MarkSpinner size={22} label="Writing your message" />
          <span>{steps.at(-1) ?? "Getting started"}</span>
        </div>
        {steps.length > 1 && (
          <ol className="text-cool-sky-200 flex flex-col gap-1 pl-9 text-xs">
            {steps.slice(0, -1).map((step, index) => (
              <li key={index}>✓ {step}</li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="rounded-chunky border-ink bg-bright-snow flex flex-col gap-3 border-2 p-4">
        <p className="text-rose-kiss-300 text-sm font-bold">{error}</p>
        <BrutalButton
          size="sm"
          variant="ghost"
          className="w-fit"
          onClick={() => void run(false)}
        >
          Try Again
        </BrutalButton>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <label
        className="sr-only"
        htmlFor={`intro-${handle}-${localBusinessId ?? businessHandle}`}
      >
        Message to @{handle}
      </label>
      <textarea
        id={`intro-${handle}-${localBusinessId ?? businessHandle}`}
        className={textareaClass}
        rows={Math.min(12, Math.max(6, Math.ceil(text.length / 60)))}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {draft && draft.hooks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-cool-sky-300 text-xs font-bold tracking-wide uppercase">
            Based on
          </span>
          {draft.hooks.map((hook) => (
            <Badge key={hook} tone="snow">
              {hook}
            </Badge>
          ))}
        </div>
      )}
      {draft && !draft.ai && (
        <p className="text-cool-sky-300 text-xs">
          Our writer is offline, so this is a simpler draft. Give it a personal
          touch before you send it.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <BrutalButton
          size="sm"
          variant="accent"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied!" : "Copy Message"}
        </BrutalButton>
        <BrutalButton
          size="sm"
          variant="ghost"
          href={`https://www.tiktok.com/@${handle}`}
        >
          Open @{handle} on TikTok
        </BrutalButton>
        <BrutalButton size="sm" variant="ghost" onClick={() => void run(true)}>
          Rewrite
        </BrutalButton>
      </div>
    </div>
  );
}
