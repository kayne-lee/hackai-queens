"use client";

import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";

/** Mutuals who already made content for a brand, with a ready intro message. */
export function WarmIntrosFeed() {
  const suggestions = api.connection.suggestions.useQuery();
  const [copied, setCopied] = useState<string | null>(null);

  if (suggestions.isLoading) {
    return <p className="text-sm font-bold text-cool-sky-300">Checking your mutuals…</p>;
  }
  const items = suggestions.data ?? [];

  if (items.length === 0) {
    return (
      <GlassCard brutal className="p-6">
        <p className="max-w-prose text-sm font-bold text-ink">
          None of your mutuals have worked with a brand we know about yet. Add the creators you
          follow back, and we&apos;ll tell you when one of them has posted for a brand.
        </p>
        <BrutalButton href="/creator/intros" size="sm" variant="primary" className="mt-4 w-fit">
          Add mutuals
        </BrutalButton>
      </GlassCard>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) => (
        <li key={item.id}>
          <GlassCard brutal className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xl font-black text-ink">{item.businessName ?? item.businessHandle}</p>
                <p className="text-sm text-cool-sky-200">
                  Your mutual <span className="font-bold text-ink">{item.mutual}</span> made content
                  for them.
                </p>
              </div>
              <Badge tone={item.stage === "ACTIVE" ? "rose" : "glass"}>
                {item.stage === "ACTIVE" ? "Recent" : "Past"}
              </Badge>
            </div>
            <p className="rounded-xl border-2 border-ink/15 bg-white px-3 py-2 text-sm text-ink">
              {item.message}
            </p>
            <div className="flex flex-wrap gap-2">
              <BrutalButton
                size="sm"
                variant="accent"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(item.message);
                    setCopied(item.id);
                    setTimeout(() => setCopied(null), 1800);
                  } catch {
                    setCopied(null);
                  }
                }}
              >
                {copied === item.id ? "Intro message copied" : "Copy intro message"}
              </BrutalButton>
              {item.postUrl && (
                <BrutalButton href={item.postUrl} size="sm" variant="ghost">
                  See their post
                </BrutalButton>
              )}
              {item.localBusinessId && (
                <BrutalButton href={`/creator/local-brands/${item.localBusinessId}`} size="sm" variant="ghost">
                  View brand
                </BrutalButton>
              )}
            </div>
          </GlassCard>
        </li>
      ))}
    </ul>
  );
}
