"use client";

import { useState } from "react";

import { FollowerSync } from "~/components/creator/follower-sync";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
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
      <FollowerSync />

      <Card className="p-6">
        <h2 className="text-ink text-lg font-black">Your mutual connections</h2>
        <p className="text-cool-sky-200 mt-1 text-sm">
          People you follow who follow you back. Add their handles and
          we&apos;ll show you who has worked with brands you could pitch.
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
            Add Mutual
          </BrutalButton>
        </form>

        <ul className="mt-4 flex flex-wrap gap-2">
          {connections.data?.map((connection) => (
            <li
              key={connection.id}
              className="border-ink bg-bright-snow text-ink shadow-brutal-sm flex items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-xs font-bold"
            >
              {connection.displayName ?? connection.otherHandle}
              {connection.isMutual ? " · mutual" : ""}
              <button
                type="button"
                onClick={() => remove.mutate({ id: connection.id })}
                aria-label={`Remove ${connection.otherHandle}`}
                className="text-rose-kiss-300 hover:text-rose-kiss-200 font-black"
              >
                ✕
              </button>
            </li>
          ))}
          {!connections.data?.length ? (
            <li className="text-cool-sky-300 text-sm">No connections yet.</li>
          ) : null}
        </ul>
      </Card>

      <section>
        <h2 className="text-ink text-lg font-black">
          Warm intro opportunities
        </h2>
        <p className="text-cool-sky-200 mt-1 text-sm">
          People in your circle (mutuals and TikTok followers) have worked with
          these local businesses. Ask for an intro instead of cold outreach.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {suggestions.data?.length ? (
            suggestions.data.map((suggestion) => (
              <Card key={suggestion.id} className="flex flex-col p-5">
                <p className="text-cool-sky-200 text-sm">
                  {suggestion.relation === "MUTUAL"
                    ? "Your mutual"
                    : "Your follower"}{" "}
                  <span className="text-ink font-bold">
                    {suggestion.mutual}
                  </span>{" "}
                  worked with{" "}
                  <span className="text-ink font-bold">
                    {suggestion.businessName ?? suggestion.businessHandle}
                  </span>
                  .
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone="gold">
                    {suggestion.stage === "ACTIVE" ? "Recent" : "Past"}
                  </Badge>
                  <span className="text-cool-sky-300 text-xs font-medium">
                    via {suggestion.creatorHandle}
                  </span>
                </div>
                <p className="rounded-chunky border-ink bg-cool-sky-900 text-ink mt-3 flex-1 border-2 p-3 text-sm">
                  {suggestion.message}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <BrutalButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void copy(suggestion.id, suggestion.message)}
                  >
                    {copied === suggestion.id
                      ? "Copied!"
                      : "Copy Intro Message"}
                  </BrutalButton>
                  <BrutalButton
                    href="/creator/portfolios"
                    variant="ghost"
                    size="sm"
                  >
                    Attach a Portfolio
                  </BrutalButton>
                </div>
              </Card>
            ))
          ) : (
            <p className="text-cool-sky-300 text-sm">
              Import your TikTok followers or add a mutual who has worked with a
              local brand to see suggestions.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
