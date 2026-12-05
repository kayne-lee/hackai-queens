"use client";

import { useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { SkeletonList } from "~/components/ui/loaders";
import { api } from "~/trpc/react";

const TEMPLATE_NAMES: Record<string, string> = {
  classic: "Brutalist",
  studio: "Studio",
  figma: "Studio",
  editorial: "Editorial",
};

export function PortfolioList() {
  const utils = api.useUtils();
  const portfolios = api.portfolio.list.useQuery();

  const remove = api.portfolio.remove.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });

  const [copied, setCopied] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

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
      <section>
        <div className="grid gap-4 md:grid-cols-2">
          {portfolios.data?.length ? (
            portfolios.data.map((portfolio) => (
              <Card key={portfolio.id} className="flex flex-col p-5">
                <h3 className="font-bold text-ink">
                  {portfolio.title ?? "Untitled portfolio"}
                </h3>
                <p className="mt-1 text-xs text-cool-sky-300">
                  {TEMPLATE_NAMES[portfolio.templateId] ?? "Brutalist"} · /p/
                  {portfolio.slug}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <BrutalButton
                    href={`/p/${portfolio.slug}`}
                    target="_blank"
                    variant="primary"
                    size="sm"
                  >
                    Open Page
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
                    {copied === portfolio.slug ? "Copied" : "Copy Link"}
                  </BrutalButton>
                  {confirming === portfolio.id ? (
                    <>
                      <BrutalButton
                        type="button"
                        variant="danger"
                        size="sm"
                        busy={remove.isPending}
                        onClick={() =>
                          remove.mutate(
                            { id: portfolio.id },
                            { onSettled: () => setConfirming(null) },
                          )
                        }
                      >
                        Confirm Delete
                      </BrutalButton>
                      <BrutalButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirming(null)}
                      >
                        Cancel
                      </BrutalButton>
                    </>
                  ) : (
                    <BrutalButton
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirming(portfolio.id)}
                    >
                      Delete
                    </BrutalButton>
                  )}
                </div>
              </Card>
            ))
          ) : portfolios.isLoading ? (
            <SkeletonList count={2} className="md:col-span-2" />
          ) : (
            <Card className="flex flex-col items-start gap-3 p-6 md:col-span-2">
              <p className="text-ink font-black">No portfolios yet</p>
              <p className="text-cool-sky-200 max-w-prose text-sm">
                Pick a brand you want to pitch and choose the videos that fit
                it. You get a link to send with your pitch.
              </p>
              <BrutalButton href="/creator/portfolios/new" size="sm">
                Build a Portfolio
              </BrutalButton>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
