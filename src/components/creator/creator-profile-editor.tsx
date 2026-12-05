"use client";

import { useEffect, useRef, useState } from "react";

import { BrandPlanChat } from "~/components/creator/brand-plan-chat";
import { TabStrip } from "~/components/creator/tab-strip";
import {
  UgcVideoTile,
  VideoModal,
  useVideoModal,
} from "~/components/creator/ugc-video";
import {
  fieldClass,
  labelClass,
  textareaClass,
} from "~/components/onboarding/wizard";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";
import { PageLoader, ScrapeProgress } from "~/components/ui/loaders";

type Form = {
  name: string;
  handleTiktok: string;
  city: string;
  bio: string;
  niche: string;
  followerCount: string;
  avgViews: string;
};

type Tab = "details" | "videos" | "plan";

const EMPTY: Form = {
  name: "",
  handleTiktok: "",
  city: "",
  bio: "",
  niche: "",
  followerCount: "",
  avgViews: "",
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "details", label: "Details" },
  { id: "videos", label: "Videos" },
  { id: "plan", label: "Brand Plan" },
];

function toCount(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0
    ? Math.round(parsed)
    : undefined;
}

function nicheTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);
}

/** First non-empty string (prefill: keep what the creator already typed). */
function firstString(...values: Array<string | undefined>): string {
  for (const value of values) {
    if (value) return value;
  }
  return "";
}

export function CreatorProfileEditor() {
  const utils = api.useUtils();
  const { data, isLoading } = api.creator.getProfile.useQuery();

  const updateProfile = api.creator.updateProfile.useMutation();
  const addItem = api.creator.addPortfolioItem.useMutation();
  const removeItem = api.creator.removePortfolioItem.useMutation();
  const previewSocial = api.creator.previewSocial.useMutation();
  const importItems = api.creator.importPortfolioItems.useMutation();

  const [tab, setTab] = useState<Tab>("details");

  const [form, setForm] = useState<Form>(EMPTY);
  const hydrated = useRef(false);
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
    setForm({
      name: data.name ?? "",
      handleTiktok: data.handleTiktok ?? "",
      city: data.city ?? "",
      bio: data.bio ?? "",
      niche: data.niche.join(", "),
      followerCount: data.followerCount?.toString() ?? "",
      avgViews: data.avgViews?.toString() ?? "",
    });
  }, [data]);

  const [notice, setNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");

  const items = data?.portfolioItems ?? [];
  const { playing, play, close } = useVideoModal();
  const handle = data?.handleTiktok ?? data?.handleIg ?? undefined;

  async function saveProfile() {
    try {
      await updateProfile.mutateAsync({
        name: form.name.trim() || undefined,
        handleTiktok: form.handleTiktok.trim() || undefined,
        city: form.city.trim() || undefined,
        bio: form.bio.trim() || undefined,
        niche: nicheTags(form.niche),
        followerCount: toCount(form.followerCount),
        avgViews: toCount(form.avgViews),
      });
      await utils.creator.getProfile.invalidate();
      setNotice("Profile saved.");
    } catch {
      setNotice("Couldn't save your profile. Try again.");
    }
  }

  async function importTiktok() {
    const handle = form.handleTiktok.trim();
    if (!handle) {
      setNotice("Add your TikTok handle first.");
      return;
    }
    setImporting(true);
    setNotice(null);
    try {
      const res = await previewSocial.mutateAsync({ handle });
      setForm((prev) => ({
        ...prev,
        name: firstString(prev.name, res.displayName),
        bio: firstString(prev.bio, res.bio),
        city: firstString(prev.city, res.city),
        followerCount: firstString(
          prev.followerCount,
          res.followerCount?.toString(),
        ),
        avgViews: firstString(prev.avgViews, res.avgViews?.toString()),
      }));

      const posts = (res.posts ?? []).filter((post) => Boolean(post.url));
      let imported = 0;
      let updated = 0;
      if (posts.length) {
        const result = await importItems.mutateAsync({
          items: posts.map((post) => ({
            url: post.url!,
            thumbnailUrl: post.thumbnail,
            title: post.caption?.slice(0, 160),
            caption: post.caption,
            tags: post.taggedHandles?.map((tag) => tag.replace(/^@/, "")),
            views: post.views,
            likes: post.likes,
            shares: post.shares,
            postedAt: post.postedAt,
          })),
          account: {
            followerCount: res.followerCount,
            followingCount: res.followingCount,
            avgViews: res.avgViews,
            totalVideos: res.totalVideos,
            totalLikes: res.totalLikes,
          },
        });
        imported = result.imported;
        updated = result.updated;
      }
      await utils.creator.getProfile.invalidate();
      const summary = [
        imported ? `Imported ${imported} new video${imported === 1 ? "" : "s"}` : null,
        updated ? `refreshed ${updated}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      setNotice(
        res.degraded
          ? res.note ?? "TikTok only returned part of your profile. Try again later."
          : summary
            ? `${summary}.`
            : "No new videos to import.",
      );
      if (imported) setTab("videos");
    } catch {
      setNotice("Import failed. Try again.");
    } finally {
      setImporting(false);
    }
  }

  async function addVideo() {
    if (!newUrl.trim()) return;
    try {
      await addItem.mutateAsync({
        type: "VIDEO",
        url: newUrl.trim(),
        title: newTitle.trim() || undefined,
      });
      setNewUrl("");
      setNewTitle("");
      await utils.creator.getProfile.invalidate();
      setNotice("Video added.");
    } catch {
      setNotice("Couldn't add that video. Check the URL.");
    }
  }

  async function removeVideo(id: string) {
    await removeItem.mutateAsync({ id });
    await utils.creator.getProfile.invalidate();
  }

  if (isLoading) return <PageLoader label="Loading your profile…" />;

  return (
    <div className="flex flex-col gap-6">
      <TabStrip
        idPrefix="profile"
        label="Profile sections"
        active={tab}
        onSelect={(next) => {
          setTab(next);
          setNotice(null);
        }}
        items={TABS}
      />

      {notice ? (
        <p className="rounded-chunky border-ink bg-royal-gold-900 text-royal-gold-100 border-2 px-3 py-2 text-sm font-medium">
          {notice}
        </p>
      ) : null}

      {tab === "details" ? (
        <Card id="profile-panel-details" role="tabpanel" aria-labelledby="profile-tab-details" className="p-6">
          <h2 className="text-ink text-lg font-black">Your Details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              Display name
              <input
                className={fieldClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              TikTok handle
              <input
                className={fieldClass}
                placeholder="@you"
                value={form.handleTiktok}
                onChange={(e) =>
                  setForm({ ...form, handleTiktok: e.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              City
              <input
                className={fieldClass}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              Niche tags (comma separated)
              <input
                className={fieldClass}
                value={form.niche}
                onChange={(e) => setForm({ ...form, niche: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              Follower count
              <input
                type="number"
                min={0}
                className={fieldClass}
                value={form.followerCount}
                onChange={(e) =>
                  setForm({ ...form, followerCount: e.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              Average views
              <input
                type="number"
                min={0}
                className={fieldClass}
                value={form.avgViews}
                onChange={(e) => setForm({ ...form, avgViews: e.target.value })}
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              Introduction
              <textarea
                className={textareaClass}
                placeholder="Who you are, your hobbies, the content you make…"
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
              />
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <BrutalButton
              busy={updateProfile.isPending}
              type="button"
              variant="primary"
              onClick={() => void saveProfile()}
              disabled={updateProfile.isPending}
            >
              {updateProfile.isPending ? "Saving" : "Save Details"}
            </BrutalButton>
            <BrutalButton
              busy={importing}
              type="button"
              variant="accent"
              onClick={() => void importTiktok()}
              disabled={importing || previewSocial.isPending}
            >
              {importing ? "Importing from TikTok" : "Import from TikTok"}
            </BrutalButton>
          </div>
          {importing ? (
            <ScrapeProgress
              className="mt-5"
              step={`Reading ${form.handleTiktok.trim() || "your TikTok"}'s latest videos`}
              meta="Downloading covers into your portfolio"
            />
          ) : null}
        </Card>
      ) : null}

      {tab === "videos" ? (
        <Card id="profile-panel-videos" role="tabpanel" aria-labelledby="profile-tab-videos" className="p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-ink text-lg font-black">Your Videos</h2>
            <span className="text-cool-sky-300 text-sm font-bold">
              {items.length} item{items.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {items.length ? (
              items.map((item) => (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <UgcVideoTile
                    video={{
                      key: item.id,
                      url: item.url,
                      thumbnail: item.thumbnailUrl,
                      handle,
                      caption: item.title ?? item.description,
                      views: item.views ?? undefined,
                      likes: item.likes ?? undefined,
                      shares: item.shares ?? undefined,
                    }}
                    onPlay={play}
                  />
                  <BrutalButton
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => void removeVideo(item.id)}
                    disabled={removeItem.isPending}
                  >
                    Remove
                  </BrutalButton>
                </div>
              ))
            ) : (
              <div className="col-span-full flex flex-wrap items-center gap-3">
                <p className="text-ink text-sm font-bold">No videos yet.</p>
                <BrutalButton
                  busy={importing}
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={() => void importTiktok()}
                  disabled={importing || previewSocial.isPending}
                >
                  {importing ? "Importing from TikTok" : "Import from TikTok"}
                </BrutalButton>
              </div>
            )}
          </div>

          <VideoModal video={playing} onClose={close} />

          <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              className={fieldClass}
              placeholder="Video URL"
              aria-label="Video URL"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
            <input
              className={fieldClass}
              placeholder="Title (optional)"
              aria-label="Video title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <BrutalButton
              type="button"
              variant="primary"
              onClick={() => void addVideo()}
              disabled={!newUrl.trim() || addItem.isPending}
            >
              Add
            </BrutalButton>
          </div>
        </Card>
      ) : null}

      {tab === "plan" ? (
        <Card id="profile-panel-plan" role="tabpanel" aria-labelledby="profile-tab-plan" className="p-6">
          <h2 className="text-ink text-lg font-black">Brand Plan</h2>
          <BrandPlanChat initialPlan={data?.brandPlan ?? ""} />
        </Card>
      ) : null}
    </div>
  );
}
