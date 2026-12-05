"use client";

import Link from "next/link";
import { useState } from "react";

import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400";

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
      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">
          Your mutual connections
        </h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          People you follow who follow you back. Import an Instagram data export
          later; add a few manually now.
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
            className={inputClass}
            placeholder="@mutual"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
          />
          <button
            type="submit"
            className="rounded-xl bg-cool-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400"
          >
            Add mutual
          </button>
        </form>

        <ul className="mt-4 flex flex-wrap gap-2">
          {connections.data?.map((connection) => (
            <li
              key={connection.id}
              className="flex items-center gap-2 rounded-full bg-cool-sky-900 px-3 py-1.5 text-xs font-medium text-cool-sky-200"
            >
              {connection.displayName ?? connection.otherHandle}
              {connection.isMutual ? " · mutual" : ""}
              <button
                type="button"
                onClick={() => remove.mutate({ id: connection.id })}
                className="text-rose-kiss-400"
              >
                ✕
              </button>
            </li>
          ))}
          {!connections.data?.length ? (
            <li className="text-sm text-cool-sky-300">No connections yet.</li>
          ) : null}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-cool-sky-100">
          Warm intro opportunities
        </h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          Your mutuals have worked with these local businesses. Ask for an intro
          instead of cold outreach.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {suggestions.data?.length ? (
            suggestions.data.map((suggestion) => (
              <article
                key={suggestion.id}
                className="glass-surface flex flex-col rounded-3xl p-5"
              >
                <p className="text-sm text-cool-sky-200">
                  Your mutual{" "}
                  <span className="font-semibold text-cool-sky-100">
                    {suggestion.mutual}
                  </span>{" "}
                  worked with{" "}
                  <span className="font-semibold text-cool-sky-100">
                    {suggestion.businessHandle}
                  </span>
                  .
                </p>
                <p className="mt-1 text-xs uppercase tracking-wide text-cool-sky-300">
                  {suggestion.stage} · {suggestion.creatorHandle}
                </p>
                <p className="mt-3 rounded-xl bg-cool-sky-900/60 p-3 text-sm text-cool-sky-100">
                  {suggestion.message}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(suggestion.id, suggestion.message)}
                    className="rounded-full bg-cool-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cool-sky-400"
                  >
                    {copied === suggestion.id ? "Copied!" : "Copy intro message"}
                  </button>
                  <Link
                    href="/creator/portfolios"
                    className="rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200 hover:bg-cool-sky-900"
                  >
                    Attach a portfolio
                  </Link>
                </div>
              </article>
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
