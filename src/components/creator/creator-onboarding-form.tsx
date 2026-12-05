"use client";

import { useEffect, useState } from "react";

import { api } from "~/trpc/react";

type Social = "INSTAGRAM" | "TIKTOK";

const inputClass =
  "w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40";
const labelClass =
  "flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200";

export function CreatorOnboardingForm() {
  const utils = api.useUtils();
  const { data, isLoading } = api.creator.getProfile.useQuery();

  const updateProfile = api.creator.updateProfile.useMutation({
    onSuccess: () => void utils.creator.getProfile.invalidate(),
  });
  const previewSocial = api.creator.previewSocial.useMutation();
  const addItem = api.creator.addPortfolioItem.useMutation({
    onSuccess: () => {
      setUrl("");
      setTitle("");
      setThumbnail("");
      void utils.creator.getProfile.invalidate();
    },
  });
  const removeItem = api.creator.removePortfolioItem.useMutation({
    onSuccess: () => void utils.creator.getProfile.invalidate(),
  });

  const [form, setForm] = useState({
    name: "",
    handleIg: "",
    handleTiktok: "",
    city: "",
    followerCount: "",
    avgViews: "",
    bio: "",
    niche: "",
  });

  useEffect(() => {
    if (!data) return;
    setForm({
      name: data.name ?? "",
      handleIg: data.handleIg ?? "",
      handleTiktok: data.handleTiktok ?? "",
      city: data.city ?? "",
      followerCount: data.followerCount?.toString() ?? "",
      avgViews: data.avgViews?.toString() ?? "",
      bio: data.bio ?? "",
      niche: data.niche.join(", "),
    });
  }, [data]);

  const [url, setUrl] = useState("");
  const [thumbnail, setThumbnail] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"VIDEO" | "IMAGE" | "PDF" | "LINK">("VIDEO");
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function onScrape(platform: Social) {
    const handle = platform === "INSTAGRAM" ? form.handleIg : form.handleTiktok;
    if (!handle) {
      setNotice(`Add your ${platform.toLowerCase()} handle first.`);
      return;
    }
    setNotice("Scraping… this can take a moment.");
    previewSocial.mutate(
      { platform, handle },
      {
        onSuccess: (res) => {
          setForm((prev) => ({
            ...prev,
            name: prev.name || res.displayName || prev.name,
            bio: prev.bio || res.bio || prev.bio,
            city: prev.city || res.city || prev.city,
            followerCount:
              prev.followerCount ||
              (res.followerCount ? String(res.followerCount) : ""),
            avgViews: prev.avgViews || (res.avgViews ? String(res.avgViews) : ""),
          }));
          setNotice(
            res.degraded
              ? res.note ?? "Live scrape unavailable; fill in manually."
              : "Prefilled from the live profile. Review and save.",
          );
        },
        onError: () => setNotice("Scrape failed; fill in manually."),
      },
    );
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body });
      const json = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !json.url) {
        setNotice(json.error ?? "Upload failed.");
        return;
      }
      setUrl(json.url);
      setType(file.type.startsWith("image/") ? "IMAGE" : file.type === "application/pdf" ? "PDF" : "VIDEO");
      setNotice("File uploaded — add it to your portfolio below.");
    } finally {
      setUploading(false);
    }
  }

  if (isLoading) {
    return <p className="text-cool-sky-200">Loading your profile…</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">Your details</h2>
        <form
          className="mt-4 grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            updateProfile.mutate({
              name: form.name || undefined,
              handleIg: form.handleIg || undefined,
              handleTiktok: form.handleTiktok || undefined,
              city: form.city || undefined,
              bio: form.bio || undefined,
              niche: form.niche
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
              followerCount: form.followerCount
                ? Number(form.followerCount)
                : undefined,
              avgViews: form.avgViews ? Number(form.avgViews) : undefined,
            });
          }}
        >
          <label className={labelClass}>
            Display name
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            City
            <input
              className={inputClass}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Instagram handle
            <input
              className={inputClass}
              placeholder="@you"
              value={form.handleIg}
              onChange={(e) => setForm({ ...form, handleIg: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            TikTok handle
            <input
              className={inputClass}
              placeholder="@you"
              value={form.handleTiktok}
              onChange={(e) => setForm({ ...form, handleTiktok: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Followers
            <input
              type="number"
              className={inputClass}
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
              className={inputClass}
              value={form.avgViews}
              onChange={(e) => setForm({ ...form, avgViews: e.target.value })}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Niche tags (comma separated)
            <input
              className={inputClass}
              placeholder="food, lifestyle, austin"
              value={form.niche}
              onChange={(e) => setForm({ ...form, niche: e.target.value })}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Introduction
            <textarea
              className={`${inputClass} min-h-24`}
              placeholder="Who you are, your hobbies, the content you make…"
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => onScrape("INSTAGRAM")}
              className="rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-medium text-cool-sky-200 hover:bg-cool-sky-900"
            >
              Prefill from Instagram
            </button>
            <button
              type="button"
              onClick={() => onScrape("TIKTOK")}
              className="rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-medium text-cool-sky-200 hover:bg-cool-sky-900"
            >
              Prefill from TikTok
            </button>
            <button
              type="submit"
              disabled={updateProfile.isPending}
              className="ml-auto rounded-full bg-cool-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400 disabled:opacity-60"
            >
              {updateProfile.isPending ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>
        {notice ? (
          <p className="mt-3 rounded-lg bg-cool-sky-900 px-3 py-2 text-sm text-cool-sky-200">
            {notice}
          </p>
        ) : null}
        {updateProfile.isSuccess ? (
          <p className="mt-3 text-sm font-medium text-cool-sky-300">
            Profile saved.
          </p>
        ) : null}
      </section>

      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">Portfolio</h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          Add a link, upload a PDF or image, or paste a video URL.
        </p>

        <div className="mt-4 flex flex-col gap-2">
          <div className="flex gap-2">
            <select
              className={inputClass}
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
            >
              <option value="VIDEO">Video</option>
              <option value="IMAGE">Image</option>
              <option value="PDF">PDF</option>
              <option value="LINK">Link</option>
            </select>
            <label className="cursor-pointer rounded-xl border border-cool-sky-800 px-3 py-2 text-sm font-medium text-cool-sky-200 hover:bg-cool-sky-900">
              {uploading ? "Uploading…" : "Upload"}
              <input
                type="file"
                className="hidden"
                accept="image/*,application/pdf,video/mp4"
                onChange={onFile}
              />
            </label>
          </div>
          <input
            className={inputClass}
            placeholder="https://… (or upload above)"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <input
            className={inputClass}
            placeholder="Thumbnail image URL (optional — shown instead of loading the video)"
            value={thumbnail}
            onChange={(e) => setThumbnail(e.target.value)}
          />
          <input
            className={inputClass}
            placeholder="Title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button
            type="button"
            disabled={!url || addItem.isPending}
            onClick={() =>
              addItem.mutate({
                type,
                url,
                thumbnailUrl: thumbnail || undefined,
                title: title || undefined,
              })
            }
            className="rounded-xl bg-cool-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400 disabled:opacity-50"
          >
            Add portfolio item
          </button>
        </div>

        <ul className="mt-5 flex flex-col gap-2">
          {data?.portfolioItems.length ? (
            data.portfolioItems.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-cool-sky-900 bg-white/70 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-cool-sky-100">
                    {item.title || item.url}
                  </p>
                  <p className="truncate text-xs text-cool-sky-300">
                    {item.type} · {item.url}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem.mutate({ id: item.id })}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-rose-kiss-400 hover:bg-rose-kiss-900"
                >
                  Remove
                </button>
              </li>
            ))
          ) : (
            <li className="text-sm text-cool-sky-300">No items yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
