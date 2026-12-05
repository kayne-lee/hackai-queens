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

export function BrandPlanChat({
  initialPlan,
  initialAgentName,
  initialInstructions,
}: {
  initialPlan: string;
  initialAgentName: string;
  initialInstructions: string;
}) {
  const utils = api.useUtils();
  const chat = api.creator.brandPlanChat.useMutation();
  const generate = api.creator.generateBrandPlan.useMutation();
  const edit = api.creator.editBrandPlan.useMutation();
  const save = api.creator.updateBrandPlan.useMutation();
  const saveAgent = api.creator.updateBrandPlanAgent.useMutation();

  const [agentName, setAgentName] = useState(initialAgentName || "Nova");
  const [instructions, setInstructions] = useState(initialInstructions);
  const [showSettings, setShowSettings] = useState(false);
  const [agentSaved, setAgentSaved] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: `Hey! I'm ${
        initialAgentName || "Nova"
      }. What kind of content do you love making, and which brands would you dream of working with?`,
    },
  ]);
  const [input, setInput] = useState("");
  const [plan, setPlan] = useState(initialPlan);
  const [saved, setSaved] = useState(false);
  const [editInstruction, setEditInstruction] = useState("");

  async function send() {
    const text = input.trim();
    if (!text || chat.isPending) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setSaved(false);
    try {
      const res = await chat.mutateAsync({ messages: next, currentPlan: plan });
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

  async function revisePlan() {
    const instruction = editInstruction.trim();
    if (!instruction || !plan.trim() || edit.isPending) return;
    try {
      const res = await edit.mutateAsync({ currentPlan: plan, instruction });
      if (res.plan) {
        setPlan(res.plan);
        setEditInstruction("");
        setSaved(false);
        await utils.creator.getProfile.invalidate();
      }
    } catch {
      // keep the current plan on failure
    }
  }

  async function savePlan() {
    await save.mutateAsync({ plan });
    setSaved(true);
    await utils.creator.getProfile.invalidate();
  }

  async function saveSettings() {
    await saveAgent.mutateAsync({ name: agentName, instructions });
    setAgentSaved(true);
    await utils.creator.getProfile.invalidate();
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={hintClass}>
          Chat with <span className="text-ink font-bold">{agentName}</span> to
          shape your direction, then generate or revise your plan.
        </p>
        <BrutalButton
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowSettings((value) => !value)}
        >
          {showSettings ? "Hide agent settings" : "Agent settings"}
        </BrutalButton>
      </div>

      {showSettings ? (
        <div className="rounded-chunky border-2 border-ink bg-white/70 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <label className={labelClass}>
              Agent name
              <input
                className={fieldClass}
                placeholder="Nova"
                value={agentName}
                onChange={(event) => {
                  setAgentName(event.target.value);
                  setAgentSaved(false);
                }}
              />
            </label>
            <label className={labelClass}>
              Instructions (how {agentName || "the agent"} should behave)
              <textarea
                className={textareaClass}
                placeholder="e.g. Be blunt and concise. Focus on paid UGC for local food brands. Push me toward higher-ticket deals."
                value={instructions}
                onChange={(event) => {
                  setInstructions(event.target.value);
                  setAgentSaved(false);
                }}
              />
            </label>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <BrutalButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void saveSettings()}
              disabled={saveAgent.isPending}
            >
              {saveAgent.isPending ? "Saving…" : "Save agent"}
            </BrutalButton>
            {agentSaved ? (
              <span className="text-sm font-medium text-cool-sky-300">
                Agent updated.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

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
          placeholder={`Message ${agentName || "the strategist"}…`}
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

      <div className="rounded-chunky border-2 border-ink bg-white/70 p-3">
        <label className={labelClass}>
          Ask {agentName || "the agent"} to edit your plan
          <div className="mt-1 flex gap-2">
            <input
              className={fieldClass}
              placeholder="e.g. make it punchier and add a goal about landing a coffee brand"
              value={editInstruction}
              onChange={(event) => setEditInstruction(event.target.value)}
              disabled={edit.isPending || !plan.trim()}
            />
            <BrutalButton
              type="button"
              variant="primary"
              onClick={() => void revisePlan()}
              disabled={!editInstruction.trim() || !plan.trim() || edit.isPending}
            >
              {edit.isPending ? "Revising…" : "Revise"}
            </BrutalButton>
          </div>
        </label>
      </div>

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
