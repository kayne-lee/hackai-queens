"use client";

import { useEffect, useRef, useState } from "react";

import { BrandPlanChat } from "~/components/creator/brand-plan-chat";
import {
  UgcVideoTile,
  VideoModal,
  useVideoModal,
} from "~/components/creator/ugc-video";
import {
  fieldClass,
  hintClass,
  labelClass,
  textareaClass,
} from "~/components/onboarding/wizard";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { cn } from "~/lib/utils";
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

const TABS: Array<{ id: Tab; label: string; desc: string }> = [
  { id: "details", label: "Details", desc: "Name, handle, niche & intro" },
  { id: "videos", label: "Videos", desc: "Your TikTok portfolio" },
  { id: "plan", label: "Brand Plan", desc: "Shape your direction" },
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

export function CreatorProfileEditor() {
  const utils = api.useUtils();
  const { data, isLoading } = api.creator.getProfile.useQuery();

  const updateProfile = api.creator.updateProfile.useMutation();
  const addItem = api.creator.addPortfolioItem.useMutation();
  const removeItem = api.creator.removePortfolioItem.useMutation();
  const importFromTikTok = api.creator.importTikTok.useMutation();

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
  const [importJobId, setImportJobId] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");

  // Poll the background TikTok import for real per-video progress.
  const importStatus = api.creator.tiktokImportStatus.useQuery(
    { jobId: importJobId ?? "" },
    {
      enabled: Boolean(importJobId),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === "DONE" || status === "FAILED" ? false : 1500;
      },
    },
  );
  const importStatusData = importStatus.data;
  const importState = importStatusData?.status;
  const importing =
    importFromTikTok.isPending ||
    (Boolean(importJobId) && importState !== "DONE" && importState !== "FAILED");
  const latestImportStep = importStatusData?.steps.slice(-1)[0];
  const importDone = latestImportStep?.done;
  const importTotal = latestImportStep?.total;
  const importHasCount =
    typeof importDone === "number" &&
    typeof importTotal === "number" &&
    importTotal > 0;
  const importValue = importHasCount
    ? Math.round((importDone / importTotal) * 100)
    : undefined;
  const importMeta = importHasCount
    ? `${importDone} / ${importTotal} videos`
    : "Downloading covers into your portfolio";

  useEffect(() => {
    if (!importStatusData) return;
    if (importStatusData.status === "DONE") {
      const result = importStatusData.result;
      setNotice(
        result
          ? `Import complete — ${result.imported} new, ${result.updated} refreshed.`
          : "Import complete.",
      );
      void utils.creator.getProfile.invalidate();
      if (result && result.imported + result.updated > 0) setTab("videos");
    } else if (importStatusData.status === "FAILED") {
      setNotice(importStatusData.error ?? "Import failed — try again.");
    }
  }, [importStatusData]);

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
      setNotice("Couldn't save your profile — try again.");
    }
  }

  async function importTiktok() {
    const handle = form.handleTiktok.trim();
    if (!handle) {
      setNotice("Add your TikTok handle first.");
      return;
    }
    setNotice(null);
    setImportJobId(null);
    try {
      const res = await importFromTikTok.mutateAsync({ handle });
      setForm((prev) => ({
        ...prev,
        handleTiktok: `@${handle.replace(/^@/, "")}`,
      }));
      setImportJobId(res.jobId);
      await utils.creator.getProfile.invalidate();
    } catch {
      setNotice("Couldn't start the import — try again.");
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
      setNotice("Couldn't add that video — check the URL.");
    }
  }

  async function removeVideo(id: string) {
    await removeItem.mutateAsync({ id });
    await utils.creator.getProfile.invalidate();
  }

  if (isLoading) return <PageLoader label="Loading your profile…" />;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setNotice(null);
              }}
              aria-pressed={active}
              className={cn(
                "rounded-chunky border-ink shadow-brutal border-2 p-5 text-left transition-[transform,box-shadow,background-color] duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
                active
                  ? "bg-cool-sky-500"
                  : "bg-bright-snow hover:bg-cool-sky-900",
              )}
            >
              <p className="text-ink text-lg font-black">{item.label}</p>
              <p className="text-ink/70 mt-1 text-sm font-medium">
                {item.desc}
              </p>
            </button>
          );
        })}
      </div>

      {notice ? (
        <p className="rounded-chunky border-ink bg-royal-gold-900 text-royal-gold-100 border-2 px-3 py-2 text-sm font-medium">
          {notice}
        </p>
      ) : null}

      {tab === "details" ? (
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-ink text-lg font-black">Your details</h2>
            <Badge tone="sky">TikTok-first</Badge>
          </div>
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
              disabled={importing}
            >
              {importing ? "Importing from TikTok" : "Import from TikTok"}
            </BrutalButton>
          </div>
          {importing ? (
            <ScrapeProgress
              className="mt-5"
              step={
                latestImportStep?.label ??
                `Reading ${form.handleTiktok.trim() || "your TikTok"}'s latest videos`
              }
              value={importValue}
              meta={importMeta}
            />
          ) : null}
        </Card>
      ) : null}

      {tab === "videos" ? (
        <Card className="p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-ink text-lg font-black">Your videos</h2>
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
              <p className="text-cool-sky-300 text-sm">
                No videos yet — import from TikTok on the Details tab, or add
                one below.
              </p>
            )}
          </div>

          <VideoModal video={playing} onClose={close} />

          <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              className={fieldClass}
              placeholder="Video URL"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
            <input
              className={fieldClass}
              placeholder="Title (optional)"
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
          <p className={`${hintClass} mt-2`}>
            Import pulls your latest TikToks and stores the covers locally, so
            thumbnails don&apos;t expire.
          </p>
        </Card>
      ) : null}

      {tab === "plan" ? (
        <Card className="p-6">
          <h2 className="text-ink text-lg font-black">Personal Brand Plan</h2>
          <BrandPlanChat initialPlan={data?.brandPlan ?? ""} />
        </Card>
      ) : null}
    </div>
  );
}
