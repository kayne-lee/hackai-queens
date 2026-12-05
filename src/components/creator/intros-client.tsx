"use client";

import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";


export function IntrosClient() {
  const utils = api.useUtils();
  const connections = api.connection.list.useQuery();
  const suggestions = api.connection.suggestions.useQuery();

  const add = api.connection.add.useMutation({
    onSuccess: () => {
      setHandle("");
      void utils.connection.list.invalidate();
      void utils.connection.suggestions.invalidate();
    },
  });
  const remove = api.connection.remove.useMutation({
    onSuccess: () => {
      void utils.connection.list.invalidate();
      void utils.connection.suggestions.invalidate();
    },
  });

  const [handle, setHandle] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <GlassCard brutal className="p-6">
        <h2 className="text-lg font-black text-ink">Your mutual connections</h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          People you follow who follow you back. Add their handles and we&apos;ll
          show you who has worked with brands you could pitch.
        </p>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!handle.trim()) return;
            add.mutate({ otherHandle: handle.trim(), platform: "INSTAGRAM" });
          }}
        >
          <input
            className={fieldClass}
            placeholder="@mutual"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
          />
          <BrutalButton type="submit" variant="primary" className="shrink-0">
            Add mutual
          </BrutalButton>
        </form>

        <ul className="mt-4 flex flex-wrap gap-2">
          {connections.data?.map((connection) => (
            <li
              key={connection.id}
              className="flex items-center gap-2 rounded-lg border-2 border-ink bg-bright-snow px-3 py-1.5 text-xs font-bold text-ink shadow-brutal-sm"
            >
              {connection.displayName ?? connection.otherHandle}
              {connection.isMutual ? " · mutual" : ""}
              <button
                type="button"
                onClick={() => remove.mutate({ id: connection.id })}
                aria-label={`Remove ${connection.otherHandle}`}
                className="font-black text-rose-kiss-300 hover:text-rose-kiss-200"
              >
                ✕
              </button>
            </li>
          ))}
          {!connections.data?.length ? (
            <li className="text-sm text-cool-sky-300">No connections yet.</li>
          ) : null}
        </ul>
      </GlassCard>

      <section>
        <h2 className="text-lg font-black text-ink">
          Warm intro opportunities
        </h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          Your mutuals have worked with these local businesses. Ask for an intro
          instead of cold outreach.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {suggestions.data?.length ? (
            suggestions.data.map((suggestion) => (
              <GlassCard
                key={suggestion.id}
                brutal
                className="flex flex-col p-5"
              >
                <p className="text-sm text-cool-sky-200">
                  Your mutual{" "}
                  <span className="font-bold text-ink">{suggestion.mutual}</span>{" "}
                  worked with{" "}
                  <span className="font-bold text-ink">
                    {suggestion.businessHandle}
                  </span>
                  .
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone="gold">{suggestion.stage}</Badge>
                  <span className="text-xs font-medium uppercase tracking-wide text-cool-sky-300">
                    {suggestion.creatorHandle}
                  </span>
                </div>
                <p className="mt-3 flex-1 rounded-chunky border-2 border-ink bg-cool-sky-900 p-3 text-sm text-ink">
                  {suggestion.message}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <BrutalButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void copy(suggestion.id, suggestion.message)}
                  >
                    {copied === suggestion.id ? "Copied!" : "Copy intro message"}
                  </BrutalButton>
                  <BrutalButton
                    href="/creator/portfolios"
                    variant="ghost"
                    size="sm"
                  >
                    Attach a portfolio
                  </BrutalButton>
                </div>
              </GlassCard>
            ))
          ) : (
            <p className="text-sm text-cool-sky-300">
              Add a mutual who has worked with a local brand to see suggestions.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
