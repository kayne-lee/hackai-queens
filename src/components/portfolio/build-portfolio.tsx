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
import { DeviceToggle } from "~/components/portfolio/device-toggle";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass, labelClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import type { PortfolioSection } from "~/lib/json";
import { paletteValues } from "~/lib/palettes";
import { api } from "~/trpc/react";

const inputClass = fieldClass;

type Include = {
  about: boolean;
  stats: boolean;
  brands: boolean;
  contact: boolean;
};

const DEFAULT_PALETTE = "cool_sky";
const DEFAULT_FONT = "geist";

const DEFAULT_INCLUDE: Include = {
  about: true,
  stats: true,
  brands: true,
  contact: true,
};

/** Guided "Build a portfolio", step 1: choose the content. */
export function BuildPortfolio() {
  const router = useRouter();
  const utils = api.useUtils();

  const profile = api.creator.getProfile.useQuery();
  const businesses = api.portfolio.brandTargets.useQuery();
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
  const creatorName = creator.name ?? "This creator";
  const where = creator.city ? ` in ${creator.city}` : "";
  const about = business
    ? `${creatorName} makes ${niche || "UGC"} videos${where}. Videos picked for ${business.name}.`
    : (creator.bio ?? `${creatorName} makes short-form UGC for local brands${where}.`);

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

  // Creator Circle default: cool sky on ink, Geist. "figma" stays a legacy key.
  const theme = { ...paletteValues(DEFAULT_PALETTE), font: DEFAULT_FONT };

  function toggleInclude(key: keyof Include) {
    setInclude((current) => ({ ...current, [key]: !current[key] }));
  }

  function start() {
    if (!selectedIds.length) return;
    create.mutate({
      title: title.trim() || undefined,
      brandName: business?.name,
      itemIds: selectedIds,
      templateId: "studio",
      palette: DEFAULT_PALETTE,
      font: DEFAULT_FONT,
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
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* ── Controls ─────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <h1 className="text-2xl font-black text-ink">Build a portfolio</h1>
              <p className="text-xs font-bold text-cool-sky-300">
                Step 1 of 2: choose content. Next you edit the page.
              </p>
            </div>
            <p className="text-sm text-cool-sky-200">
              Pick videos and sections. You get a link you can send to a brand.
            </p>

            <label className={labelClass}>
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
          </Card>

          <Card className="flex flex-col gap-4 p-6">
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
          </Card>

          <Card className="flex flex-col gap-3 p-6">
            <h2 className="text-lg font-black text-ink">Sections</h2>
            <p className="text-sm text-cool-sky-200">
              Pulled from your profile. You can edit them after.
            </p>
            {(
              [
                ["about", "About", "A short intro and where you're based"],
                ["stats", "Reach", "Followers, average views and per-video stats"],
                ["brands", "Brands", "Brands you've made videos for"],
                ["contact", "Contact", "How a brand reaches you"],
              ] as Array<[keyof Include, string, string]>
            ).map(([key, label, description]) => (
              <label
                key={key}
                className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-ink/20 p-3 transition-colors hover:border-ink has-focus-visible:border-ink"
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
          </Card>

          <div className="flex items-center gap-3">
            <BrutalButton
              type="button"
              variant="primary"
              onClick={start}
              disabled={!selectedIds.length}
              busy={create.isPending}
            >
              Create Portfolio
            </BrutalButton>
            <span className="text-xs font-medium text-cool-sky-300">
              {selectedIds.length
                ? "You can change all of this later."
                : "Pick at least one video."}
            </span>
          </div>
        </div>

        {/* ── Live preview ─────────────────────────────────────────── */}
        <div className="flex flex-col gap-2 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-ink">
              Live preview
            </span>
            <DeviceToggle value={device} onChange={setDevice} />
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
