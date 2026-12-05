"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  PortfolioView,
  type PortfolioCreatorView,
  type PortfolioItemView,
} from "~/components/portfolio/portfolio-view";
import { compact } from "~/components/portfolio/templates/shared";
import { VideoPicker, recommendIds, type PickerBusiness, type PickerItem } from "~/components/portfolio/video-picker";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import type { PortfolioSection } from "~/lib/json";
import { paletteValues } from "~/lib/palettes";
import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-medium text-ink shadow-brutal-sm outline-none transition placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40";

type Include = {
  about: boolean;
  stats: boolean;
  brands: boolean;
  contact: boolean;
};

const DEFAULT_INCLUDE: Include = {
  about: true,
  stats: true,
  brands: true,
  contact: true,
};

/** Guided "Build a portfolio" — step 1: choose the content. */
export function BuildPortfolio() {
  const router = useRouter();
  const utils = api.useUtils();

  const profile = api.creator.getProfile.useQuery();
  const businesses = api.portfolio.listBusinesses.useQuery();
  const create = api.portfolio.create.useMutation({
    onSuccess: async (result) => {
      await utils.portfolio.list.invalidate();
      router.push(`/creator/portfolios/${result.id}`);
    },
  });

  const [businessId, setBusinessId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [include, setInclude] = useState<Include>(DEFAULT_INCLUDE);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [hydrated, setHydrated] = useState(false);

  const items = useMemo(
    () => (profile.data?.portfolioItems ?? []) as PickerItem[],
    [profile.data],
  );
  const businessList = useMemo(
    () => (businesses.data ?? []) as PickerBusiness[],
    [businesses.data],
  );
  const business = businessList.find((candidate) => candidate.id === businessId);

  const recommendedIds = useMemo(
    () => recommendIds(items, businessId, businessList, 4),
    [items, businessId, businessList],
  );

  // Pre-select recommendations on load and whenever the target business changes.
  useEffect(() => {
    if (!profile.data) return;
    if (!hydrated) {
      setHydrated(true);
      setSelectedIds(recommendedIds);
      return;
    }
    setSelectedIds(recommendedIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, profile.data]);

  // Keep the title in sync with the chosen business until the creator types one.
  const [titleTouched, setTitleTouched] = useState(false);
  useEffect(() => {
    if (titleTouched) return;
    setTitle(
      business
        ? `For ${business.name}`
        : `${profile.data?.name ?? "My"} portfolio`,
    );
  }, [business, profile.data?.name, titleTouched]);

  const creator = profile.data;
  if (profile.isLoading) {
    return <p className="text-cool-sky-200">Loading your videos…</p>;
  }
  if (!creator) {
    return <p className="text-cool-sky-200">Creator profile not found.</p>;
  }

  const handle = creator.handleTiktok ?? creator.handleIg ?? undefined;
  const niche = creator.niche.join(" & ");
  const about = business
    ? `Hi ${business.name}! I'm ${creator.name ?? "a creator"}, a ${
        niche || "UGC"
      } creator. Here's work that fits your brand.`
    : (creator.bio ??
      `Hi, I'm ${creator.name ?? "a creator"}. I make short-form UGC for local brands.`);

  const viewCreator: PortfolioCreatorView = {
    name: creator.name ?? "Creator",
    handleTiktok: creator.handleTiktok,
    handleIg: creator.handleIg,
    city: creator.city,
    followerCount: creator.followerCount,
    avgViews: creator.avgViews,
    totalVideos: creator.totalVideos,
    totalLikes: creator.totalLikes,
  };
  const viewItems: PortfolioItemView[] = creator.portfolioItems.map((item) => ({
    id: item.id,
    type: item.type,
    url: item.url,
    thumbnailUrl: item.thumbnailUrl,
    title: item.title,
    description: item.description,
    tags: item.tags,
    views: item.views,
    likes: item.likes,
    shares: item.shares,
  }));

  const selectedForPreview = selectedIds.filter((id) =>
    viewItems.some((item) => item.id === id),
  );
  const sections: PortfolioSection[] = [];
  if (include.about) {
    sections.push({ id: "about", type: "about", title: "About", body: about });
  }
  sections.push({
    id: "work",
    type: "videos",
    title: "Selected work",
    itemIds: selectedForPreview,
  });
  if (include.stats) {
    sections.push({
      id: "stats",
      type: "stats",
      title: "Reach",
      metrics: [
        { label: "Followers", value: compact(creator.followerCount) },
        { label: "Avg views", value: compact(creator.avgViews) },
        { label: "Videos", value: compact(creator.totalVideos) },
        { label: "Total likes", value: compact(creator.totalLikes) },
      ],
    });
  }
  if (include.contact) {
    sections.push({
      id: "contact",
      type: "contact",
      title: "Work with me",
      body: `DM ${handle ?? creator.name ?? "me"} or reply to this link.`,
    });
  }

  const theme = { ...paletteValues("figma"), font: "poppins" };

  function toggleInclude(key: keyof Include) {
    setInclude((current) => ({ ...current, [key]: !current[key] }));
  }

  function start() {
    if (!selectedIds.length) return;
    create.mutate({
      title: title.trim() || undefined,
      businessId: businessId ?? undefined,
      itemIds: selectedIds,
      templateId: "studio",
      palette: "figma",
      font: "poppins",
      include: {
        about: include.about,
        stats: include.stats,
        brands: include.brands,
        contact: include.contact,
      },
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 rounded-chunky border-2 border-ink bg-bright-snow px-4 py-3 shadow-brutal-sm">
        {["Choose content", "Style it", "Publish & share"].map((step, index) => (
          <span key={step} className="flex items-center gap-2">
            {index > 0 ? <span className="text-cool-sky-300">→</span> : null}
            <Badge tone={index === 0 ? "sky" : "glass"}>{`${index + 1} ${step}`}</Badge>
          </span>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* ── Controls ─────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">
          <GlassCard brutal className="flex flex-col gap-4 p-6">
            <h1 className="text-2xl font-black text-ink">Build a portfolio</h1>
            <p className="text-sm text-cool-sky-200">
              Choose what goes in, then style it. We&apos;ll turn it into a page
              you can send to any business.
            </p>

            <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-ink">
              Portfolio title
              <input
                className={inputClass}
                value={title}
                onChange={(event) => {
                  setTitleTouched(true);
                  setTitle(event.target.value);
                }}
              />
            </label>
          </GlassCard>

          <GlassCard brutal className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-ink">Choose your videos</h2>
              <Badge tone="gold">{selectedIds.length} picked</Badge>
            </div>
            <VideoPicker
              items={items}
              handle={handle}
              selectedIds={selectedIds}
              onChange={setSelectedIds}
              recommendedIds={recommendedIds}
              businesses={businessList}
              businessId={businessId}
              onBusinessChange={setBusinessId}
              maxSelect={12}
            />
          </GlassCard>

          <GlassCard brutal className="flex flex-col gap-3 p-6">
            <h2 className="text-lg font-black text-ink">
              What should the page include?
            </h2>
            <p className="text-sm text-cool-sky-200">
              Toggle sections on or off. Everything is pulled from your profile —
              edit it any time.
            </p>
            {(
              [
                ["about", "About me", "Short intro in your voice, plus where you're based"],
                ["stats", "Reach & numbers", "Followers, views and stats under each clip"],
                ["brands", "Brands I've worked with", "Show past collabs as proof"],
                ["contact", "Contact", "Tell them how to reach you"],
              ] as Array<[keyof Include, string, string]>
            ).map(([key, label, description]) => (
              <label
                key={key}
                className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-ink/20 p-3"
              >
                <input
                  type="checkbox"
                  checked={include[key]}
                  onChange={() => toggleInclude(key)}
                  className="mt-1 h-4 w-4 accent-cool-sky-500"
                />
                <span>
                  <span className="block text-sm font-bold text-ink">{label}</span>
                  <span className="block text-xs text-cool-sky-200">
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </GlassCard>

          <div className="flex items-center gap-3">
            <BrutalButton
              type="button"
              variant="primary"
              onClick={start}
              disabled={!selectedIds.length || create.isPending}
            >
              {create.isPending ? "Building…" : "Next: Style it →"}
            </BrutalButton>
            <span className="text-xs font-medium text-cool-sky-300">
              You can change any of this later.
            </span>
          </div>
        </div>

        {/* ── Live preview ─────────────────────────────────────────── */}
        <div className="flex flex-col gap-2 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wide text-ink">
              Live preview
            </span>
            <div className="flex items-center gap-1 rounded-full border-2 border-ink bg-white p-0.5">
              {(["desktop", "mobile"] as const).map((deviceOption) => (
                <button
                  key={deviceOption}
                  type="button"
                  onClick={() => setDevice(deviceOption)}
                  aria-pressed={device === deviceOption}
                  className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                    device === deviceOption
                      ? "bg-ink text-white"
                      : "text-ink hover:bg-cool-sky-900"
                  }`}
                >
                  {deviceOption}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-chunky border-2 border-ink bg-cool-sky-900/20 shadow-brutal">
            <div
              className={
                device === "mobile"
                  ? "mx-auto max-w-[390px] p-2"
                  : "w-full"
              }
            >
              <div className="max-h-[calc(100vh-12rem)] overflow-y-auto rounded-lg">
                <PortfolioView
                  title={title}
                  templateId="studio"
                  theme={theme}
                  creator={viewCreator}
                  sections={sections}
                  items={viewItems}
                  preview
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
