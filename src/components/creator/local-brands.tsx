"use client";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { api } from "~/trpc/react";

const KIND_LABEL: Record<string, string> = {
  COAUTHOR: "Collab post",
  TAGGED_POST: "Tagged them",
  BUSINESS_TAG: "Featured by them",
  TIKTOK_MENTION: "TikTok video",
};

function compact(value: number | null | undefined): string | null {
  if (value == null) return null;
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

/**
 * Off-platform local businesses in the creator's city that already work with
 * UGC creators. Shown when there's no warm intro and the business isn't on
 * the platform: it's still a brand that's proven to hire creators.
 */
export function LocalBrands() {
  const utils = api.useUtils();
  const query = api.creator.localBusinesses.useQuery(undefined, {
    // Keep polling while a discovery job is running.
    refetchInterval: (q) => {
      const status = q.state.data?.discovery?.status;
      return status === "PENDING" || status === "RUNNING" ? 5000 : false;
    },
  });
  const refresh = api.creator.refreshLocalBusinesses.useMutation({
    onSuccess: () => void utils.creator.localBusinesses.invalidate(),
  });

  const data = query.data;
  if (query.isLoading) {
    return <p className="text-sm font-bold text-cool-sky-300">Loading local brands…</p>;
  }
  if (!data?.supported || !data.city) {
    return (
      <GlassCard brutal className="p-6">
        <h2 className="text-lg font-black text-ink">Local brands hiring creators</h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          We're starting in Kingston, ON. Set your city to Kingston in your profile to see local
          businesses that already work with UGC creators.
        </p>
      </GlassCard>
    );
  }

  const running = data.discovery?.status === "PENDING" || data.discovery?.status === "RUNNING";
  const { recommendations, stats } = data;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-ink">
            Local brands hiring creators in {data.city.name}
          </h2>
          <p className="mt-1 text-sm text-cool-sky-200">
            Not on the platform yet, but already working with UGC creators.
            {stats ? ` ${stats.checked} of ${stats.total} local businesses checked.` : ""}
          </p>
        </div>
        {running ? (
          <Badge tone="gold">Scanning {data.city.name}…</Badge>
        ) : recommendations.length === 0 ? (
          <BrutalButton
            size="sm"
            variant="primary"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            Scan {data.city.name}
          </BrutalButton>
        ) : null}
      </div>

      {recommendations.length === 0 ? (
        <GlassCard brutal className="p-6">
          <p className="text-sm font-bold text-ink">
            {running
              ? "We're finding local businesses and checking who they've worked with. This takes a few minutes."
              : "No local brands with creator collaborations found yet."}
          </p>
        </GlassCard>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {recommendations.map((business) => {
            const followers = compact(business.igFollowers);
            return (
              <li key={business.id}>
                <GlassCard brutal className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-black text-ink">{business.name}</h3>
                      <p className="text-xs font-bold uppercase tracking-wide text-cool-sky-300">
                        {[business.category, business.address].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <Badge tone={business.ugcStatus === "CONFIRMED" ? "rose" : "sky"}>
                      {business.ugcStatus === "CONFIRMED" ? "Hires creators" : "Creators post here"}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {business.mutuals.length > 0 && (
                      <Badge tone="gold">Warm intro: {business.mutuals.map((m) => `@${m}`).join(", ")}</Badge>
                    )}
                    {business.nicheFit && <Badge tone="glass">Fits your niche</Badge>}
                  </div>

                  {business.creators.length > 0 && (
                    <p className="text-sm text-ink">
                      <span className="font-bold">Worked with: </span>
                      {business.creators.slice(0, 4).map((handle) => `@${handle}`).join(", ")}
                      {business.creators.length > 4 ? ` +${business.creators.length - 4}` : ""}
                    </p>
                  )}

                  <ul className="flex flex-col gap-1.5">
                    {business.evidence.map((item, index) => (
                      <li key={`${item.url ?? index}`} className="text-xs text-cool-sky-200">
                        <span className="font-bold text-ink">
                          {KIND_LABEL[item.kind] ?? item.kind}
                          {item.sponsored ? " · sponsored/gifted" : ""}
                        </span>{" "}
                        by{" "}
                        {item.url ? (
                          <a href={item.url} target="_blank" rel="noreferrer" className="underline">
                            @{item.creatorHandle}
                          </a>
                        ) : (
                          `@${item.creatorHandle}`
                        )}
                        {item.caption ? ` · “${item.caption.slice(0, 90)}${item.caption.length > 90 ? "…" : ""}”` : ""}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    {business.igHandle && (
                      <BrutalButton
                        href={`https://www.instagram.com/${business.igHandle}/`}
                        size="sm"
                        variant="ghost"
                      >
                        @{business.igHandle}
                        {followers ? ` · ${followers}` : ""}
                      </BrutalButton>
                    )}
                    {business.websiteUrl && (
                      <BrutalButton href={business.websiteUrl} size="sm" variant="ghost">
                        Website
                      </BrutalButton>
                    )}
                    <BrutalButton href="/creator/portfolios" size="sm" variant="primary">
                      Build a pitch portfolio
                    </BrutalButton>
                  </div>
                </GlassCard>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
