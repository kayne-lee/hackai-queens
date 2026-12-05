"use client";

import { useState } from "react";

import {
  fieldClass,
  hintClass,
  labelClass,
  textareaClass,
} from "~/components/onboarding/wizard";
import { BrutalButton } from "~/components/ui/brutal-button";
import { api } from "~/trpc/react";

type ChatMessage = { role: "user" | "assistant"; content: string };

const OPENING =
  "Hey! I'm your brand strategist. What kind of content do you love making, and which brands would you dream of working with?";

export function BrandPlanChat({ initialPlan }: { initialPlan: string }) {
  const utils = api.useUtils();
  const chat = api.creator.brandPlanChat.useMutation();
  const generate = api.creator.generateBrandPlan.useMutation();
  const save = api.creator.updateBrandPlan.useMutation();

  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: OPENING },
  ]);
  const [input, setInput] = useState("");
  const [plan, setPlan] = useState(initialPlan);
  const [saved, setSaved] = useState(false);

  async function send() {
    const text = input.trim();
    if (!text || chat.isPending) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setSaved(false);
    try {
      const res = await chat.mutateAsync({ messages: next });
      setMessages([...next, { role: "assistant", content: res.reply }]);
    } catch {
      setMessages([
        ...next,
        { role: "assistant", content: "Something went wrong — try that again." },
      ]);
    }
  }

  async function makePlan() {
    const res = await generate.mutateAsync({ messages });
    if (res.plan) {
      setPlan(res.plan);
      setSaved(false);
      await utils.creator.getProfile.invalidate();
    }
  }

  async function savePlan() {
    await save.mutateAsync({ plan });
    setSaved(true);
    await utils.creator.getProfile.invalidate();
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className={hintClass}>
        Chat with the strategist to get clear on where you&apos;re heading, then
        generate a plan and save it to your portfolio.
      </p>

      <div className="rounded-chunky flex max-h-80 flex-col gap-2 overflow-y-auto border-2 border-ink bg-white/70 p-3">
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

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input
          className={fieldClass}
          placeholder="Tell the strategist…"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={chat.isPending}
        />
        <BrutalButton
          type="submit"
          variant="primary"
          disabled={!input.trim() || chat.isPending}
        >
          Send
        </BrutalButton>
      </form>

      <div className="flex flex-wrap gap-2">
        <BrutalButton
          type="button"
          variant="accent"
          onClick={() => void makePlan()}
          disabled={generate.isPending || messages.length < 3}
        >
          {generate.isPending ? "Drafting…" : "Generate my plan"}
        </BrutalButton>
      </div>

      <label className={`${labelClass} mt-2`}>
        Your Personal Brand Plan
        <textarea
          className={textareaClass}
          value={plan}
          placeholder="Your direction, the brands you want, your style and goals…"
          onChange={(event) => {
            setPlan(event.target.value);
            setSaved(false);
          }}
        />
      </label>
      <div className="flex items-center gap-2">
        <BrutalButton
          type="button"
          variant="primary"
          onClick={() => void savePlan()}
          disabled={save.isPending || !plan.trim()}
        >
          {save.isPending ? "Saving…" : "Save plan"}
        </BrutalButton>
        {saved ? (
          <span className="text-sm font-medium text-cool-sky-300">
            Saved to your portfolio.
          </span>
        ) : null}
      </div>
    </div>
  );
}
