"use client";

import { useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";
import { SkeletonList, ThinkingBlocks } from "~/components/ui/loaders";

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
      <Card className="p-6">
        <h2 className="text-ink text-lg font-black">Create a portfolio</h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ title: title || undefined });
              setTitle("");
            }}
          >
            <p className="text-ink text-sm font-bold">From template</p>
            <input
              className={fieldClass}
              placeholder="Portfolio title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <BrutalButton
              type="submit"
              variant="primary"
              size="sm"
              className="mt-1 w-fit"
            >
              Create
            </BrutalButton>
          </form>

          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!businessId) return;
              generate.mutate({ businessId });
            }}
          >
            <p className="text-ink text-sm font-bold">
              Targeted for a business
            </p>
            <select
              className={fieldClass}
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
            <BrutalButton
              busy={generate.isPending}
              type="submit"
              variant="ghost"
              size="sm"
              disabled={!businessId || generate.isPending}
              className="mt-1 w-fit"
            >
              {generate.isPending ? "Tailoring" : "Generate targeted"}
            </BrutalButton>
          </form>
        </div>
        {generate.isPending ? (
          <ThinkingBlocks
            className="mt-6"
            label="Tailoring a portfolio"
            caption="Picking the videos this brand will care about most…"
          />
        ) : null}
      </Card>

      <section>
        <h2 className="text-ink text-lg font-black">Your portfolios</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {portfolios.isLoading ? (
            <SkeletonList
              count={2}
              label="Loading portfolios"
              className="md:col-span-2 md:grid-cols-2"
            />
          ) : portfolios.data?.length ? (
            portfolios.data.map((portfolio) => (
              <Card key={portfolio.id} className="flex flex-col p-5">
                <h3 className="text-ink font-bold">
                  {portfolio.title ?? "Untitled portfolio"}
                </h3>
                <p className="text-cool-sky-300 mt-1 text-xs">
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
              </Card>
            ))
          ) : (
            <p className="text-cool-sky-300 text-sm">
              No portfolios yet — create one above.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
