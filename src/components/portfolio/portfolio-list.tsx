"use client";

import Link from "next/link";
import { useState } from "react";

import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400";

export function PortfolioList() {
  const utils = api.useUtils();
  const portfolios = api.portfolio.list.useQuery();
  const businesses = api.portfolio.listBusinesses.useQuery();

  const create = api.portfolio.create.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });
  const generate = api.portfolio.generateForBusiness.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });
  const remove = api.portfolio.remove.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });

  const [title, setTitle] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(slug: string) {
    const url = `${window.location.origin}/p/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(slug);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">
          Create a portfolio
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ title: title || undefined });
              setTitle("");
            }}
          >
            <p className="text-sm font-medium text-cool-sky-200">From template</p>
            <input
              className={inputClass}
              placeholder="Portfolio title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button
              type="submit"
              className="w-fit rounded-full bg-cool-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400"
            >
              Create
            </button>
          </form>

          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!businessId) return;
              generate.mutate({ businessId });
            }}
          >
            <p className="text-sm font-medium text-cool-sky-200">
              Targeted for a business
            </p>
            <select
              className={inputClass}
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
            >
              <option value="">Pick a business…</option>
              {businesses.data?.map((business) => (
                <option key={business.id} value={business.id}>
                  {business.name}
                  {business.city ? ` — ${business.city}` : ""}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!businessId || generate.isPending}
              className="w-fit rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-semibold text-cool-sky-200 hover:bg-cool-sky-900 disabled:opacity-50"
            >
              {generate.isPending ? "Tailoring…" : "Generate targeted"}
            </button>
          </form>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-cool-sky-100">
          Your portfolios
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {portfolios.data?.length ? (
            portfolios.data.map((portfolio) => (
              <article
                key={portfolio.id}
                className="glass-surface flex flex-col rounded-3xl p-5"
              >
                <h3 className="font-semibold text-cool-sky-100">
                  {portfolio.title ?? "Untitled portfolio"}
                </h3>
                <p className="mt-1 text-xs text-cool-sky-300">
                  /p/{portfolio.slug} · {portfolio.templateId}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/p/${portfolio.slug}`}
                    target="_blank"
                    className="rounded-full bg-cool-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cool-sky-400"
                  >
                    Open
                  </Link>
                  <Link
                    href={`/creator/portfolios/${portfolio.id}`}
                    className="rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200 hover:bg-cool-sky-900"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => void copy(portfolio.slug)}
                    className="rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200 hover:bg-cool-sky-900"
                  >
                    {copied === portfolio.slug ? "Copied!" : "Copy link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove.mutate({ id: portfolio.id })}
                    className="rounded-full border border-rose-kiss-800 px-3 py-1.5 text-xs font-medium text-rose-kiss-400 hover:bg-rose-kiss-900"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))
          ) : (
            <p className="text-sm text-cool-sky-300">
              No portfolios yet — create one above.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
