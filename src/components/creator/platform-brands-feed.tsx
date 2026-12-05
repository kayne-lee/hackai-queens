"use client";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";

function budget(min: number | null, max: number | null): string | null {
  if (min == null && max == null) return null;
  if (min != null && max != null) return `$${min}–$${max} per video`;
  return `From $${min ?? max} per video`;
}

/** Businesses on Creator Circle that are looking for creators. */
export function PlatformBrandsFeed() {
  const brands = api.creator.platformBrands.useQuery();

  if (brands.isLoading) {
    return <p className="text-sm font-bold text-cool-sky-300">Loading brands…</p>;
  }
  const items = brands.data ?? [];

  if (items.length === 0) {
    return (
      <GlassCard brutal className="p-6">
        <p className="max-w-prose text-sm font-bold text-ink">
          No brands have joined Creator Circle near you yet. When one does, it shows up here, and
          you&apos;ll see why you&apos;re a fit.
        </p>
      </GlassCard>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {items.map((brand) => {
        const price = budget(brand.budgetMin, brand.budgetMax);
        const place = [brand.category, brand.city].filter(Boolean).join(" in ");
        return (
          <li key={brand.id}>
            <GlassCard brutal className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xl font-black text-ink">{brand.name}</p>
                  {place && <p className="text-sm text-cool-sky-200">{place}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {brand.match ? (
                    <Badge tone="rose">{Math.round(brand.match.score * 100)}% match</Badge>
                  ) : (
                    <Badge tone="glass">Looking for creators</Badge>
                  )}
                  {price && <Badge tone="gold">{price}</Badge>}
                </div>
              </div>
              {brand.match?.reason && (
                <p className="text-sm font-bold text-ink">{brand.match.reason}</p>
              )}
              {brand.lookingFor && (
                <p className="max-w-prose text-sm text-cool-sky-200">
                  <span className="font-bold text-ink">They want: </span>
                  {brand.lookingFor}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <BrutalButton href="/creator/portfolios" size="sm" variant="primary">
                  Build a pitch portfolio
                </BrutalButton>
                {brand.igHandle && (
                  <BrutalButton
                    href={`https://www.instagram.com/${brand.igHandle.replace(/^@/, "")}/`}
                    size="sm"
                    variant="ghost"
                  >
                    {brand.igHandle.startsWith("@") ? brand.igHandle : `@${brand.igHandle}`}
                  </BrutalButton>
                )}
              </div>
            </GlassCard>
          </li>
        );
      })}
    </ul>
  );
}
