"use client";

import { useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";

export function PortfolioList() {
  const utils = api.useUtils();
  const portfolios = api.portfolio.list.useQuery();

  const remove = api.portfolio.remove.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });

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
      <GlassCard
        brutal
        className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="text-lg font-black text-ink">Build a portfolio</h2>
          <p className="mt-1 max-w-prose text-sm text-cool-sky-200">
            Pick your best videos, choose a business to tailor it for, and
            we&apos;ll guide you from content to publish.
          </p>
        </div>
        <BrutalButton
          href="/creator/portfolios/new"
          variant="primary"
          className="w-fit"
        >
          Build a portfolio →
        </BrutalButton>
      </GlassCard>

      <section>
        <h2 className="text-lg font-black text-ink">Your portfolios</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {portfolios.data?.length ? (
            portfolios.data.map((portfolio) => (
              <GlassCard key={portfolio.id} brutal className="flex flex-col p-5">
                <h3 className="font-bold text-ink">
                  {portfolio.title ?? "Untitled portfolio"}
                </h3>
                <p className="mt-1 text-xs text-cool-sky-300">
                  /p/{portfolio.slug} · {portfolio.templateId}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <BrutalButton
                    href={`/p/${portfolio.slug}`}
                    target="_blank"
                    variant="primary"
                    size="sm"
                  >
                    Open
                  </BrutalButton>
                  <BrutalButton
                    href={`/creator/portfolios/${portfolio.id}`}
                    variant="ghost"
                    size="sm"
                  >
                    Edit
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void copy(portfolio.slug)}
                  >
                    {copied === portfolio.slug ? "Copied!" : "Copy link"}
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => remove.mutate({ id: portfolio.id })}
                  >
                    Delete
                  </BrutalButton>
                </div>
              </GlassCard>
            ))
          ) : (
            <p className="text-sm text-cool-sky-300">
              No portfolios yet — build your first one above.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
