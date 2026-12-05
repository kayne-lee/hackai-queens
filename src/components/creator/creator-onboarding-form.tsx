"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  Wizard,
  WizardNotice,
  WizardSummary,
  fieldClass,
  hintClass,
  labelClass,
  textareaClass,
  type WizardNoticeTone,
  type WizardStep,
} from "~/components/onboarding/wizard";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { BusyDots, PageLoader, ScrapeProgress } from "~/components/ui/loaders";
import { api } from "~/trpc/react";
import { cn } from "~/lib/utils";

type PortfolioType = "VIDEO" | "IMAGE" | "PDF" | "LINK";

type CreatorForm = {
  name: string;
  handleTiktok: string;
  city: string;
  followerCount: string;
  avgViews: string;
  bio: string;
  niche: string;
};

const EMPTY_FORM: CreatorForm = {
  name: "",
  handleTiktok: "",
  city: "",
  followerCount: "",
  avgViews: "",
  bio: "",
  niche: "",
};

type Notice = { tone: WizardNoticeTone; text: string };

function toCount(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.round(parsed);
}

function formatCount(value: string): string {
  const parsed = toCount(value);
  return parsed === undefined ? "" : parsed.toLocaleString();
}

export function CreatorOnboardingForm() {
  const router = useRouter();
  const utils = api.useUtils();
  const { data, isLoading } = api.creator.getProfile.useQuery();

  const updateProfile = api.creator.updateProfile.useMutation();
  const previewSocial = api.creator.previewSocial.useMutation();
  const addItem = api.creator.addPortfolioItem.useMutation();
  const removeItem = api.creator.removePortfolioItem.useMutation();
  const importItems = api.creator.importPortfolioItems.useMutation();

  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [scraping, setScraping] = useState(false);

  const [form, setForm] = useState<CreatorForm>(EMPTY_FORM);
  const hydrated = useRef(false);

  /** Hydrate once from the server so later invalidations don't clobber edits. */
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
    setForm({
      name: data.name ?? "",
      handleTiktok: data.handleTiktok ?? "",
      city: data.city ?? "",
      followerCount: data.followerCount?.toString() ?? "",
      avgViews: data.avgViews?.toString() ?? "",
      bio: data.bio ?? "",
      niche: data.niche.join(", "),
    });
  }, [data]);

  // Portfolio composer state.
  const [url, setUrl] = useState("");
  const [thumbnail, setThumbnail] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<PortfolioType>("VIDEO");
  const [uploading, setUploading] = useState(false);

  const portfolioItems = data?.portfolioItems ?? [];

  function nicheTags(): string[] {
    return form.niche
      .split(",")
      .map((tag) => tag.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 12);
  }

  function profilePayload() {
    return {
      name: form.name.trim() || undefined,
      handleTiktok: form.handleTiktok.trim() || undefined,
      city: form.city.trim() || undefined,
      bio: form.bio.trim() || undefined,
      niche: nicheTags(),
      followerCount: toCount(form.followerCount),
      avgViews: toCount(form.avgViews),
    };
  }

  /** Persist the whole profile — used as each step advances. */
  async function saveProfile() {
    await updateProfile.mutateAsync(profilePayload());
    await utils.creator.getProfile.invalidate();
  }

  function changeStep(next: number) {
    setNotice(null);
    setStep(next);
  }

  async function onPrefill() {
    const handle = form.handleTiktok.trim();
    if (!handle) {
      setNotice({
        tone: "warn",
        text: "Add your TikTok handle on the previous step first.",
      });
      return;
    }

    setScraping(true);
    setNotice(null);

    try {
      const res = await previewSocial.mutateAsync({ handle });
      setForm((prev) => ({
        ...prev,
        name: prev.name || res.displayName || "",
        bio: prev.bio || res.bio || "",
        city: prev.city || res.city || "",
        followerCount:
          prev.followerCount ||
          (res.followerCount ? String(res.followerCount) : ""),
        avgViews: prev.avgViews || (res.avgViews ? String(res.avgViews) : ""),
      }));

      // Auto-import the latest videos (newest first) into the portfolio. The
      // mutation dedupes by URL, so re-running this never creates duplicates.
      const posts = (res.posts ?? []).filter((post) => Boolean(post.url));
      let imported = 0;
      if (posts.length) {
        const result = await importItems.mutateAsync({
          items: posts.map((post) => ({
            url: post.url as string,
            thumbnailUrl: post.thumbnail,
            title: post.caption?.slice(0, 160),
            caption: post.caption,
            tags: post.taggedHandles?.map((tag) => tag.replace(/^@/, "")),
          })),
        });
        imported = result.imported;
        await utils.creator.getProfile.invalidate();
      }

      if (res.degraded) {
        setNotice({
          tone: "warn",
          text:
            res.note ??
            "Live scrape was limited — review the fields and add videos manually.",
        });
      } else {
        setNotice({
          tone: "success",
          text: imported
            ? `Prefilled your profile and imported ${imported} TikTok video${
                imported === 1 ? "" : "s"
              }. Review and continue.`
            : "Prefilled from your live TikTok profile. Review and continue.",
        });
      }
    } catch {
      setNotice({
        tone: "error",
        text: "Scrape failed — you can fill everything in manually.",
      });
    } finally {
      setScraping(false);
    }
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
        setNotice({ tone: "error", text: json.error ?? "Upload failed." });
        return;
      }
      setUrl(json.url);
      setType(
        file.type.startsWith("image/")
          ? "IMAGE"
          : file.type === "application/pdf"
            ? "PDF"
            : "VIDEO",
      );
      setTitle(
        (prev) => prev || file.name.replace(/\.[^.]+$/, "").slice(0, 160),
      );
      setNotice({
        tone: "success",
        text: "File uploaded — add it to your portfolio below.",
      });
    } catch {
      setNotice({ tone: "error", text: "Upload failed. Try a smaller file." });
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function onAddItem() {
    if (!url.trim()) return;
    try {
      await addItem.mutateAsync({
        type,
        url: url.trim(),
        thumbnailUrl: thumbnail.trim() || undefined,
        title: title.trim() || undefined,
      });
      setUrl("");
      setThumbnail("");
      setTitle("");
      await utils.creator.getProfile.invalidate();
      setNotice({ tone: "success", text: "Added to your portfolio." });
    } catch {
      setNotice({
        tone: "error",
        text: "Couldn't add that item. Check the URL and try again.",
      });
    }
  }

  async function onRemoveItem(id: string) {
    try {
      await removeItem.mutateAsync({ id });
      await utils.creator.getProfile.invalidate();
    } catch {
      setNotice({ tone: "error", text: "Couldn't remove that item." });
    }
  }

  const steps: WizardStep[] = [
    {
      id: "socials",
      title: "Handle & socials",
      description: "Who you are and where we can find your content.",
      isValid: () =>
        form.name.trim().length > 0 && form.handleTiktok.trim().length > 0,
      onNext: saveProfile,
    },
    {
      id: "prefill",
      title: "Import from TikTok",
      description:
        "Pull your public bio and stats, and import your latest videos into your portfolio — or skip and add them yourself.",
      optional: true,
      onNext: saveProfile,
    },
    {
      id: "portfolio",
      title: "Portfolio",
      description:
        "Upload past work, a PDF, or an image — or paste a link. Add as many as you like.",
      optional: true,
    },
    {
      id: "questionnaire",
      title: "Questionnaire",
      description:
        "Your introduction and reach. We use this to rank you for brand deals.",
      isValid: () => form.bio.trim().length > 0,
      onNext: saveProfile,
    },
    {
      id: "review",
      title: "Review",
      description:
        "Check everything, then finish and head to your creator dashboard.",
    },
  ];

  async function onComplete() {
    await saveProfile();
    router.push("/creator");
  }

  if (isLoading) {
    return <PageLoader label="Loading your profile…" />;
  }

  return (
    <Wizard
      current={step}
      onStepChange={changeStep}
      steps={steps}
      onComplete={onComplete}
      eyebrow={
        step === 0
          ? "Creator onboarding"
          : `Creator onboarding · step ${step + 1}`
      }
      notice={
        notice ? (
          <WizardNotice tone={notice.tone}>{notice.text}</WizardNotice>
        ) : null
      }
      completeLabel="Finish"
    >
      {step === 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={`${labelClass} sm:col-span-2`}>
              Display name
              <input
                className={fieldClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="How brands will see you"
                autoComplete="name"
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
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
            <label className={`${labelClass} sm:col-span-2`}>
              City
              <input
                className={fieldClass}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Austin, TX"
              />
            </label>
          </div>
          <p className={hintClass}>
            Add a display name and your TikTok handle to continue.
          </p>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <p className="text-cool-sky-200 text-sm leading-relaxed">
            We&apos;ll read your public TikTok profile, fill in your name, bio,
            city, followers and average views, and import your latest videos
            into your portfolio. TikTok is viewable without logging in, so this
            is the most reliable way to build your portfolio.
          </p>
          <BrutalButton
            type="button"
            variant="primary"
            fullWidth
            onClick={() => void onPrefill()}
            busy={scraping || importItems.isPending}
            disabled={previewSocial.isPending}
          >
            {scraping || importItems.isPending
              ? "Importing from TikTok"
              : "Import from TikTok"}
          </BrutalButton>
          {scraping || importItems.isPending ? (
            <ScrapeProgress
              step={
                importItems.isPending
                  ? "Adding videos to your portfolio"
                  : `Reading ${form.handleTiktok.trim() || "your TikTok"}'s latest videos`
              }
              meta={importItems.isPending ? "Step 2 of 2" : "Step 1 of 2"}
              value={importItems.isPending ? 80 : undefined}
            />
          ) : null}
          <WizardSummary
            items={[
              { label: "Display name", value: form.name },
              { label: "City", value: form.city },
              { label: "Followers", value: formatCount(form.followerCount) },
              { label: "Average views", value: formatCount(form.avgViews) },
            ]}
          />
          <p className={hintClass}>
            Optional — skip this and fill the questionnaire in manually.
          </p>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <div className="rounded-chunky border-ink shadow-brutal-sm bg-bright-snow border-2 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={labelClass}>
                Type
                <select
                  className={fieldClass}
                  value={type}
                  onChange={(e) => setType(e.target.value as PortfolioType)}
                >
                  <option value="VIDEO">Video</option>
                  <option value="IMAGE">Image</option>
                  <option value="PDF">PDF</option>
                  <option value="LINK">Link</option>
                </select>
              </label>
              <div className="text-ink flex flex-col gap-1.5 text-sm font-bold">
                File upload
                <label
                  className={cn(
                    "rounded-chunky border-ink bg-bright-snow text-ink shadow-brutal-sm focus-within:ring-cool-sky-400/40 inline-flex cursor-pointer items-center justify-center gap-2 border-2 px-4 py-2.5 text-sm font-bold transition focus-within:ring-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
                    uploading && "pointer-events-none",
                  )}
                >
                  {uploading ? (
                    <>
                      Uploading <BusyDots />
                    </>
                  ) : (
                    "Choose a file"
                  )}
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/*,application/pdf,video/mp4"
                    onChange={(e) => void onFile(e)}
                    disabled={uploading}
                  />
                </label>
                <span className={hintClass}>
                  Images, PDF, or MP4 · up to 25 MB
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-3">
              <label className={labelClass}>
                Video / page URL
                <input
                  className={fieldClass}
                  placeholder="https://…"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label className={labelClass}>
                Thumbnail image URL (optional)
                <input
                  className={fieldClass}
                  placeholder="Shown instead of loading the video"
                  value={thumbnail}
                  onChange={(e) => setThumbnail(e.target.value)}
                />
              </label>
              <label className={labelClass}>
                Title (optional)
                <input
                  className={fieldClass}
                  placeholder="e.g. Taco shop review"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <BrutalButton
                busy={addItem.isPending}
                type="button"
                variant="accent"
                onClick={() => void onAddItem()}
                disabled={!url.trim() || addItem.isPending}
                className="self-start"
              >
                {addItem.isPending ? "Adding" : "Add portfolio item"}
              </BrutalButton>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-cool-sky-300 text-sm font-black tracking-[0.14em] uppercase">
                Your portfolio
              </h3>
              <span className="text-cool-sky-300 text-xs font-bold">
                {portfolioItems.length} item
                {portfolioItems.length === 1 ? "" : "s"}
              </span>
            </div>
            <ul className="mt-3 flex flex-col gap-2">
              {portfolioItems.length ? (
                portfolioItems.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-chunky border-ink shadow-brutal-sm bg-bright-snow flex items-start justify-between gap-3 border-2 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="ink">{item.type}</Badge>
                        <p className="text-ink truncate text-sm font-bold">
                          {item.title || item.url}
                        </p>
                      </div>
                      <p className="text-cool-sky-300 mt-1 truncate text-xs">
                        {item.url}
                      </p>
                    </div>
                    <BrutalButton
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => void onRemoveItem(item.id)}
                      disabled={removeItem.isPending}
                      className="shrink-0"
                    >
                      Remove
                    </BrutalButton>
                  </li>
                ))
              ) : (
                <li className="rounded-chunky border-ink/40 text-cool-sky-300 border-2 border-dashed px-3 py-4 text-sm">
                  No items yet — add one above, or skip and add it later.
                </li>
              )}
            </ul>
          </div>
          <p className={hintClass}>
            Optional, but a portfolio makes your matches and targeted UGC
            portfolios much stronger.
          </p>
        </>
      ) : null}

      {step === 3 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`${labelClass} sm:col-span-2`}>
            Introduction
            <textarea
              className={textareaClass}
              placeholder="Who you are, your hobbies, the content you make…"
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Follower count
            <input
              type="number"
              min={0}
              step={1}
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
              step={1}
              className={fieldClass}
              value={form.avgViews}
              onChange={(e) => setForm({ ...form, avgViews: e.target.value })}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Niche tags (comma separated)
            <input
              className={fieldClass}
              placeholder="food, lifestyle, austin"
              value={form.niche}
              onChange={(e) => setForm({ ...form, niche: e.target.value })}
            />
          </label>
          <p className={`${hintClass} sm:col-span-2`}>
            Your introduction is required — it&apos;s the first thing brands
            read.
          </p>
        </div>
      ) : null}

      {step === 4 ? (
        <>
          <WizardSummary
            items={[
              { label: "Display name", value: form.name },
              { label: "TikTok", value: form.handleTiktok },
              { label: "City", value: form.city },
              { label: "Followers", value: formatCount(form.followerCount) },
              { label: "Average views", value: formatCount(form.avgViews) },
              {
                label: "Niche tags",
                value: nicheTags().length ? nicheTags().join(", ") : "",
              },
              {
                label: "Portfolio",
                value: `${portfolioItems.length} item${
                  portfolioItems.length === 1 ? "" : "s"
                }`,
              },
            ]}
          />

          <div className="rounded-chunky border-ink shadow-brutal-sm bg-bright-snow border-2 p-4">
            <p className="text-cool-sky-300 text-[0.65rem] font-black tracking-[0.14em] uppercase">
              Introduction
            </p>
            <p className="text-cool-sky-200 mt-1 text-sm whitespace-pre-line">
              {form.bio || "No introduction yet."}
            </p>
          </div>

          {portfolioItems.length ? (
            <div className="rounded-chunky border-ink shadow-brutal-sm bg-bright-snow border-2 p-4">
              <p className="text-cool-sky-300 text-[0.65rem] font-black tracking-[0.14em] uppercase">
                Portfolio preview
              </p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {portfolioItems.slice(0, 3).map((item) => (
                  <li key={item.id} className="flex items-center gap-2 text-sm">
                    <Badge tone="sky">{item.type}</Badge>
                    <span className="text-ink truncate font-medium">
                      {item.title || item.url}
                    </span>
                  </li>
                ))}
                {portfolioItems.length > 3 ? (
                  <li className="text-cool-sky-300 text-xs">
                    +{portfolioItems.length - 3} more
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}

          <p className={hintClass}>
            Everything is saved as you go — you can edit it any time from your
            dashboard.
          </p>
        </>
      ) : null}
    </Wizard>
  );
}
