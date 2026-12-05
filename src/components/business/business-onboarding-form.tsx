"use client";

import { useEffect, useState } from "react";

import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40";
const labelClass =
  "flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200";

const QUESTIONS = [
  "What kind of business are you?",
  "What kind of creators are you looking for?",
];

export function BusinessOnboardingForm() {
  const utils = api.useUtils();
  const { data, isLoading } = api.business.getProfile.useQuery();

  const updateProfile = api.business.updateProfile.useMutation({
    onSuccess: () => void utils.business.getProfile.invalidate(),
  });
  const addAnswer = api.business.addAnswer.useMutation();
  const startDiscovery = api.business.startDiscovery.useMutation({
    onSuccess: () => void utils.business.discoveryStatus.invalidate(),
  });

  const [form, setForm] = useState({
    name: "",
    igHandle: "",
    tiktokHandle: "",
    websiteUrl: "",
    mapsUrl: "",
    category: "",
    city: "",
    budgetMin: "",
    budgetMax: "",
  });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      name: data.name ?? "",
      igHandle: data.igHandle ?? "",
      tiktokHandle: data.tiktokHandle ?? "",
      websiteUrl: data.websiteUrl ?? "",
      mapsUrl: data.mapsUrl ?? "",
      category: data.category ?? "",
      city: data.city ?? "",
      budgetMin: data.budgetMin?.toString() ?? "",
      budgetMax: data.budgetMax?.toString() ?? "",
    });
    setAnswers(
      Object.fromEntries(data.answers.map((a) => [a.question, a.answer])),
    );
  }, [data]);

  async function onSave() {
    setNotice(null);
    await updateProfile.mutateAsync({
      name: form.name || undefined,
      igHandle: form.igHandle || undefined,
      tiktokHandle: form.tiktokHandle || undefined,
      websiteUrl: form.websiteUrl || undefined,
      mapsUrl: form.mapsUrl || undefined,
      category: form.category || undefined,
      city: form.city || undefined,
      budgetMin: form.budgetMin ? Number(form.budgetMin) : undefined,
      budgetMax: form.budgetMax ? Number(form.budgetMax) : undefined,
    });

    const existing = new Set((data?.answers ?? []).map((a) => a.question));
    for (const question of QUESTIONS) {
      const answer = answers[question]?.trim();
      if (answer && !existing.has(question)) {
        await addAnswer.mutateAsync({ question, answer });
      }
    }

    await utils.business.getProfile.invalidate();
    setNotice("Saved. You can start discovery now.");
  }

  if (isLoading) {
    return <p className="text-cool-sky-200">Loading your business…</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">
          About your business
        </h2>
        <form
          className="mt-4 grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
        >
          <label className={labelClass}>
            Business name
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Category
            <input
              className={inputClass}
              placeholder="Restaurant, Fitness…"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Instagram
            <input
              className={inputClass}
              placeholder="@yourbrand"
              value={form.igHandle}
              onChange={(e) => setForm({ ...form, igHandle: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            TikTok
            <input
              className={inputClass}
              placeholder="@yourbrand"
              value={form.tiktokHandle}
              onChange={(e) => setForm({ ...form, tiktokHandle: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Website
            <input
              className={inputClass}
              placeholder="https://…"
              value={form.websiteUrl}
              onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Google Maps link
            <input
              className={inputClass}
              placeholder="https://maps…"
              value={form.mapsUrl}
              onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })}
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
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              Budget min ($)
              <input
                type="number"
                className={inputClass}
                value={form.budgetMin}
                onChange={(e) =>
                  setForm({ ...form, budgetMin: e.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              Budget max ($)
              <input
                type="number"
                className={inputClass}
                value={form.budgetMax}
                onChange={(e) =>
                  setForm({ ...form, budgetMax: e.target.value })
                }
              />
            </label>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={updateProfile.isPending || addAnswer.isPending}
              className="rounded-full bg-cool-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400 disabled:opacity-60"
            >
              {updateProfile.isPending ? "Saving…" : "Save business"}
            </button>
            <button
              type="button"
              onClick={() => {
                startDiscovery.mutate();
                setNotice("Discovery started — matching creators now.");
              }}
              className="rounded-full border border-cool-sky-800 px-5 py-2 text-sm font-semibold text-cool-sky-200 hover:bg-cool-sky-900"
            >
              Start discovery
            </button>
          </div>
        </form>
        {notice ? (
          <p className="mt-3 rounded-lg bg-cool-sky-900 px-3 py-2 text-sm text-cool-sky-200">
            {notice}
          </p>
        ) : null}
      </section>

      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">
          What do you need?
        </h2>
        <p className="mt-1 text-sm text-cool-sky-200">
          Answer while discovery runs — we use these to rank creators.
        </p>
        <div className="mt-4 flex flex-col gap-4">
          {QUESTIONS.map((question) => (
            <label key={question} className={labelClass}>
              {question}
              <textarea
                className={`${inputClass} min-h-20`}
                value={answers[question] ?? ""}
                onChange={(e) =>
                  setAnswers({ ...answers, [question]: e.target.value })
                }
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
