"use client";

import { useState } from "react";

import { fieldClass, hintClass } from "~/components/onboarding/wizard";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Markdown } from "~/components/ui/markdown";
import { api } from "~/trpc/react";
import { ThinkingBlocks } from "~/components/ui/loaders";

type ChatMessage = { role: "user" | "assistant"; content: string };

/**
 * Split the agent's reply into the visible message and an optional proposed
 * plan. The agent wraps a plan in <plan>...</plan> when it's ready (or when the
 * creator asks for a change); the app only saves it once the creator approves.
 */
function extractPlan(text: string): { reply: string; plan: string | null } {
  const match = text.match(/<plan>([\s\S]*?)<\/plan>/i);
  if (!match) return { reply: text.trim(), plan: null };
  const plan = (match[1] ?? "").trim();
  const reply = text.replace(match[0], "").trim();
  return { reply, plan: plan || null };
}

/** While streaming, hide everything from an opening <plan> onward. */
function visibleWhileStreaming(text: string): string {
  return text.replace(/<plan>[\s\S]*$/i, "").trim();
}

const ASSISTANT_BUBBLE =
  "max-w-[85%] self-start whitespace-pre-line rounded-chunky rounded-bl-md border-2 border-ink bg-bright-snow px-3 py-2 text-sm text-ink shadow-brutal-sm";
const USER_BUBBLE =
  "max-w-[85%] self-end whitespace-pre-line rounded-chunky rounded-br-md border-2 border-ink bg-cool-sky-500 px-3 py-2 text-sm font-medium text-ink";

export function BrandPlanChat({
  initialPlan,
  onboarding = false,
  onSaved,
}: {
  initialPlan: string;
  /** Onboarding mode: shorter intro hint, and the parent gates "finish". */
  onboarding?: boolean;
  /** Called after a proposed plan is approved and saved. */
  onSaved?: (plan: string) => void;
}) {
  const utils = api.useUtils();
  const chat = api.creator.brandPlanChat.useMutation();
  const save = api.creator.updateBrandPlan.useMutation();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hey, I'm Nova — your brand strategist. What kind of content do you love making, and which brands would you dream of working with?",
    },
  ]);
  const [input, setInput] = useState("");
  const [plan, setPlan] = useState(initialPlan);
  const [proposed, setProposed] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [streamFull, setStreamFull] = useState("");

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setProposed(null);
    setSaved(false);
    setSending(true);
    setStreamFull("");

    let full = "";
    try {
      const response = await fetch("/api/brand-plan/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next, currentPlan: plan }),
      });
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf("\n");
          if (!line) continue;
          try {
            const event = JSON.parse(line) as { text?: string };
            if (typeof event.text === "string") {
              full = event.text;
              setStreamFull(full);
            }
          } catch {
            // ignore malformed partial line
          }
        }
      }

      if (!full.trim()) {
        const fallback = await chat.mutateAsync({
          messages: next,
          currentPlan: plan,
        });
        full = fallback.reply;
      }
    } catch {
      // Streaming failed — fall back to the non-streaming mutation.
      try {
        const fallback = await chat.mutateAsync({
          messages: next,
          currentPlan: plan,
        });
        full = fallback.reply;
      } catch {
        full = "Something went wrong — try that again.";
      }
    }

    const { reply, plan: proposal } = extractPlan(full);
    setMessages([...next, { role: "assistant", content: reply || "…" }]);
    if (proposal) setProposed(proposal);
    setSending(false);
    setStreamFull("");
  }

  async function approve() {
    if (!proposed || save.isPending) return;
    await save.mutateAsync({ plan: proposed });
    setPlan(proposed);
    setProposed(null);
    setSaved(true);
    onSaved?.(proposed);
    await utils.creator.getProfile.invalidate();
  }

  const streaming = visibleWhileStreaming(streamFull);

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className={hintClass}>
        {onboarding
          ? "Nova reads your TikTok bio and helps you pick the community and vertical you want to grow in. When you're ready, she'll propose a plan — approve it to finish."
          : "Chat with Nova. When you've nailed your direction, she'll propose a plan — approve it and it's saved to your portfolio."}
      </p>

      <div className="rounded-chunky border-ink bg-cool-sky-900 flex max-h-[26rem] flex-col gap-3 overflow-y-auto border-2 p-3">
        {messages.map((message, index) => (
          <div
            key={index}
            className={message.role === "user" ? USER_BUBBLE : ASSISTANT_BUBBLE}
          >
            {message.role === "assistant" ? (
              <Markdown>{message.content}</Markdown>
            ) : (
              message.content
            )}
          </div>
        ))}
        {sending ? (
          <div className={ASSISTANT_BUBBLE}>
            {streaming ? (
              <Markdown>{streaming}</Markdown>
            ) : (
              <ThinkingBlocks
                small
                label="Nova is thinking"
                className="items-start"
              />
            )}
          </div>
        ) : null}
      </div>

      {proposed ? (
        <div className="rounded-chunky border-ink bg-royal-gold-900 border-2 p-4">
          <p className="text-royal-gold-100 text-[0.7rem] font-black tracking-[0.16em] uppercase">
            Nova&apos;s proposed plan
          </p>
          <div className="text-royal-gold-100 mt-2">
            <Markdown>{proposed}</Markdown>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <BrutalButton
              busy={save.isPending}
              type="button"
              variant="accent"
              onClick={() => void approve()}
              disabled={save.isPending}
            >
              {save.isPending ? "Saving" : "Approve & Save Plan"}
            </BrutalButton>
            <BrutalButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setProposed(null)}
            >
              Keep Chatting
            </BrutalButton>
          </div>
        </div>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input
          className={fieldClass}
          placeholder="Message Nova…"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={sending}
        />
        <BrutalButton
          busy={sending}
          type="submit"
          variant="primary"
          disabled={!input.trim() || sending}
        >
          Send
        </BrutalButton>
      </form>

      {plan ? (
        <div className="rounded-chunky border-ink bg-bright-snow border-2 p-4">
          <p className="text-cool-sky-300 text-[0.7rem] font-black tracking-[0.16em] uppercase">
            Your saved plan
          </p>
          <div className="text-ink mt-2">
            <Markdown>{plan}</Markdown>
          </div>
          {saved ? (
            <p className="text-cool-sky-300 mt-2 text-sm font-medium">
              Saved to your portfolio.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
