"use client";

import { useState } from "react";

import {
  fieldClass,
  hintClass,
} from "~/components/onboarding/wizard";
import { BrutalButton } from "~/components/ui/brutal-button";
import { api } from "~/trpc/react";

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

export function BrandPlanChat({ initialPlan }: { initialPlan: string }) {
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

  async function send() {
    const text = input.trim();
    if (!text || chat.isPending) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setSaved(false);
    try {
      const res = await chat.mutateAsync({ messages: next, currentPlan: plan });
      const { reply, plan: proposal } = extractPlan(res.reply);
      setMessages([
        ...next,
        { role: "assistant", content: reply || "…" },
      ]);
      if (proposal) setProposed(proposal);
    } catch {
      setMessages([
        ...next,
        { role: "assistant", content: "Something went wrong — try that again." },
      ]);
    }
  }

  async function approve() {
    if (!proposed || save.isPending) return;
    await save.mutateAsync({ plan: proposed });
    setPlan(proposed);
    setProposed(null);
    setSaved(true);
    await utils.creator.getProfile.invalidate();
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className={hintClass}>
        Chat with Nova. When you&apos;ve nailed your direction, she&apos;ll
        propose a plan — approve it and it&apos;s saved to your portfolio.
      </p>

      <div className="rounded-chunky flex max-h-[26rem] flex-col gap-3 overflow-y-auto border-2 border-ink bg-white/70 p-3">
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === "user"
                ? "rounded-2xl bg-cool-sky-500 px-3 py-2 text-sm font-medium self-end text-ink"
                : "rounded-2xl bg-bright-snow px-3 py-2 text-sm self-start text-cool-sky-100"
            }
          >
            {message.content}
          </div>
        ))}
        {chat.isPending ? (
          <div className="rounded-2xl bg-bright-snow px-3 py-2 text-sm self-start text-cool-sky-300">
            …
          </div>
        ) : null}
      </div>

      {proposed ? (
        <div className="rounded-chunky border-2 border-ink bg-royal-gold-900 p-4">
          <p className="text-royal-gold-100 text-[0.7rem] font-black uppercase tracking-[0.16em]">
            Nova&apos;s proposed plan
          </p>
          <p className="text-royal-gold-100 mt-2 whitespace-pre-line text-sm leading-relaxed">
            {proposed}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <BrutalButton
              type="button"
              variant="accent"
              onClick={() => void approve()}
              disabled={save.isPending}
            >
              {save.isPending ? "Saving…" : "Approve & save plan"}
            </BrutalButton>
            <BrutalButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setProposed(null)}
            >
              Keep chatting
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
          disabled={chat.isPending}
        />
        <BrutalButton
          type="submit"
          variant="primary"
          disabled={!input.trim() || chat.isPending}
        >
          {chat.isPending ? "…" : "Send"}
        </BrutalButton>
      </form>

      {plan ? (
        <div className="rounded-chunky border-2 border-ink bg-white/70 p-4">
          <p className="text-cool-sky-300 text-[0.7rem] font-black uppercase tracking-[0.16em]">
            Your saved plan
          </p>
          <p className="text-ink mt-2 whitespace-pre-line text-sm leading-relaxed">
            {plan}
          </p>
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
