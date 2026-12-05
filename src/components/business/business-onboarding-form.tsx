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
import { api } from "~/trpc/react";

const QUESTIONS = [
  "What kind of business are you?",
  "What kind of creators are you looking for?",
];

type BusinessForm = {
  name: string;
  igHandle: string;
  tiktokHandle: string;
  websiteUrl: string;
  mapsUrl: string;
  category: string;
  city: string;
  budgetMin: string;
  budgetMax: string;
};

const EMPTY_FORM: BusinessForm = {
  name: "",
  igHandle: "",
  tiktokHandle: "",
  websiteUrl: "",
  mapsUrl: "",
  category: "",
  city: "",
  budgetMin: "",
  budgetMax: "",
};

type Notice = { tone: WizardNoticeTone; text: string };

function toBudget(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.round(parsed);
}

export function BusinessOnboardingForm() {
  const router = useRouter();
  const utils = api.useUtils();
  const { data, isLoading } = api.business.getProfile.useQuery();

  const updateProfile = api.business.updateProfile.useMutation();
  const addAnswer = api.business.addAnswer.useMutation();
  const enrichFromSocial = api.business.enrichFromSocial.useMutation();
  const startDiscovery = api.business.startDiscovery.useMutation();

  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [analysing, setAnalysing] = useState(false);

  const [form, setForm] = useState<BusinessForm>(EMPTY_FORM);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const hydrated = useRef(false);

  /** Hydrate once from the server so later invalidations don't clobber edits. */
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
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

  const savedAnswers = new Map(
    (data?.answers ?? []).map((answer) => [answer.question, answer.answer]),
  );

  function budgetRangeValid(): boolean {
    const min = form.budgetMin.trim() ? toBudget(form.budgetMin) : undefined;
    const max = form.budgetMax.trim() ? toBudget(form.budgetMax) : undefined;
    if (form.budgetMin.trim() && min === undefined) return false;
    if (form.budgetMax.trim() && max === undefined) return false;
    if (min !== undefined && max !== undefined) return max >= min;
    return true;
  }

  function profilePayload() {
    return {
      name: form.name.trim() || undefined,
      igHandle: form.igHandle.trim() || undefined,
      tiktokHandle: form.tiktokHandle.trim() || undefined,
      websiteUrl: form.websiteUrl.trim() || undefined,
      mapsUrl: form.mapsUrl.trim() || undefined,
      category: form.category.trim() || undefined,
      city: form.city.trim() || undefined,
      budgetMin: toBudget(form.budgetMin),
      budgetMax: toBudget(form.budgetMax),
    };
  }

  /**
   * Persist the profile. Every save includes the budget fields so the existing
   * "saving the business also saves budget" behaviour is preserved.
   */
  async function saveProfile() {
    await updateProfile.mutateAsync(profilePayload());
    await utils.business.getProfile.invalidate();
  }

  /**
   * Insert only answers we haven't stored yet — `addAnswer` always creates a
   * new row, so we diff against the freshest profile first.
   */
  async function saveAnswers(): Promise<number> {
    const fresh = await utils.business.getProfile.fetch();
    const existing = new Set((fresh?.answers ?? []).map((a) => a.question));
    let added = 0;

    for (const question of QUESTIONS) {
      const answer = answers[question]?.trim();
      if (answer && !existing.has(question)) {
        await addAnswer.mutateAsync({ question, answer });
        existing.add(question);
        added += 1;
      }
    }

    await utils.business.getProfile.invalidate();
    return added;
  }

  function changeStep(next: number) {
    setNotice(null);
    setStep(next);
  }

  async function onEnrich() {
    const hasLinks = Boolean(
      form.igHandle.trim() ||
      form.tiktokHandle.trim() ||
      form.websiteUrl.trim(),
    );
    if (!hasLinks) {
      setNotice({
        tone: "warn",
        text: "Add an Instagram, TikTok or website link first.",
      });
      return;
    }

    setEnriching(true);
    setNotice({ tone: "info", text: "Queueing background analysis…" });
    try {
      await saveProfile();
      const res = await enrichFromSocial.mutateAsync();
      if (!res.jobs.length) {
        setNotice({
          tone: "warn",
          text: "Nothing to analyse yet — add a social handle or website first.",
        });
        return;
      }
      setNotice({
        tone: "success",
        text: `Analysis queued (${res.jobs.length} job${
          res.jobs.length === 1 ? "" : "s"
        }). It runs in the background — keep going with onboarding.`,
      });
    } catch {
      setNotice({
        tone: "error",
        text: "Couldn't start enrichment. You can retry from your dashboard.",
      });
    } finally {
      setEnriching(false);
    }
  }

  async function onRunAnalysis() {
    setAnalysing(true);
    setNotice({ tone: "info", text: "Queueing discovery…" });
    try {
      await saveProfile();
      const res = await startDiscovery.mutateAsync();
      await utils.business.discoveryStatus.invalidate();
      setNotice({
        tone: "success",
        text: `Discovery queued (${res.jobs.length} job${
          res.jobs.length === 1 ? "" : "s"
        }). Matches will show up on your dashboard.`,
      });
    } catch {
      setNotice({
        tone: "error",
        text: "Couldn't start discovery. You can retry from your dashboard.",
      });
    } finally {
      setAnalysing(false);
    }
  }

  const steps: WizardStep[] = [
    {
      id: "business",
      title: "Business info & URLs",
      description:
        "The basics plus the links we can learn from. Add as many as you have.",
      isValid: () =>
        form.name.trim().length > 0 &&
        (form.category.trim().length > 0 || form.websiteUrl.trim().length > 0),
      onNext: saveProfile,
    },
    {
      id: "enrich",
      title: "Enrich from social",
      description:
        "Optional: analyse your Instagram, TikTok or website in the background while you finish onboarding.",
      optional: true,
      onNext: saveProfile,
    },
    {
      id: "needs",
      title: "What you need",
      description:
        "Two quick questions. We use these to rank creators — on-platform creators first.",
      optional: true,
      onNext: async () => {
        await saveAnswers();
      },
    },
    {
      id: "logistics",
      title: "Logistics",
      description:
        "Optional budget range per post. Skip it if you're not sure yet.",
      optional: true,
      isValid: budgetRangeValid,
      onNext: saveProfile,
    },
    {
      id: "review",
      title: "Review",
      description:
        "Check everything, then finish to start matching local creators.",
    },
  ];

  async function onComplete() {
    await saveAnswers();
    await saveProfile();
    await startDiscovery.mutateAsync();
    await utils.business.discoveryStatus.invalidate();
    router.push("/business");
  }

  if (isLoading) {
    return (
      <div className="rounded-chunky border-ink shadow-brutal-sm mx-auto w-full max-w-3xl border-2 bg-bright-snow p-8">
        <p className="text-cool-sky-200 text-sm font-medium">
          Loading your business…
        </p>
      </div>
    );
  }

  return (
    <Wizard
      current={step}
      onStepChange={changeStep}
      steps={steps}
      onComplete={onComplete}
      eyebrow={
        step === 0
          ? "Business onboarding"
          : `Business onboarding · step ${step + 1}`
      }
      notice={
        notice ? (
          <WizardNotice tone={notice.tone}>{notice.text}</WizardNotice>
        ) : null
      }
      completeLabel="Finish & find creators"
    >
      {step === 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              Business name
              <input
                className={fieldClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Taco Loco"
                autoComplete="organization"
              />
            </label>
            <label className={labelClass}>
              Category
              <input
                className={fieldClass}
                placeholder="Restaurant, Fitness…"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              Instagram
              <input
                className={fieldClass}
                placeholder="@yourbrand"
                value={form.igHandle}
                onChange={(e) => setForm({ ...form, igHandle: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              TikTok
              <input
                className={fieldClass}
                placeholder="@yourbrand"
                value={form.tiktokHandle}
                onChange={(e) =>
                  setForm({ ...form, tiktokHandle: e.target.value })
                }
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              Website
              <input
                className={fieldClass}
                placeholder="https://…"
                value={form.websiteUrl}
                onChange={(e) =>
                  setForm({ ...form, websiteUrl: e.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              Google Maps link
              <input
                className={fieldClass}
                placeholder="https://maps…"
                value={form.mapsUrl}
                onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })}
              />
            </label>
            <label className={labelClass}>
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
            Add a business name plus a category or website to continue.
          </p>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <p className="text-cool-sky-200 text-sm leading-relaxed">
            Analysis runs as background jobs: we scrape your public profile and
            site, summarise your content, and use it to rank creator matches.
            You can keep onboarding while it works.
          </p>

          <div className="rounded-chunky border-ink shadow-brutal-sm border-2 bg-bright-snow p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="sky">Enrich</Badge>
              <h3 className="text-ink text-base font-black">
                Read my public profile
              </h3>
            </div>
            <p className="text-cool-sky-200 mt-1 text-sm">
              Queues Instagram, TikTok and website scrapes for the links above.
              Live scraping can degrade — nothing breaks if it does.
            </p>
            <BrutalButton
              type="button"
              variant="primary"
              onClick={() => void onEnrich()}
              disabled={enriching || analysing}
              className="mt-3"
            >
              {enriching ? "Queueing analysis…" : "Analyse my socials"}
            </BrutalButton>
          </div>

          <div className="rounded-chunky border-ink shadow-brutal-sm border-2 bg-bright-snow p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="gold">Discover</Badge>
              <h3 className="text-ink text-base font-black">
                Run analysis now
              </h3>
            </div>
            <p className="text-cool-sky-200 mt-1 text-sm">
              Starts discovery immediately. You can also do this from the
              dashboard once onboarding is done.
            </p>
            <BrutalButton
              type="button"
              variant="accent"
              onClick={() => void onRunAnalysis()}
              disabled={enriching || analysing}
              className="mt-3"
            >
              {analysing ? "Starting discovery…" : "Run analysis"}
            </BrutalButton>
          </div>

          <p className={hintClass}>
            Optional — skip this and start discovery at the end.
          </p>
        </>
      ) : null}

      {step === 2 ? (
        <div className="flex flex-col gap-4">
          {QUESTIONS.map((question) => {
            const saved = savedAnswers.get(question);
            const edited = saved !== undefined && answers[question] !== saved;
            return (
              <label key={question} className={labelClass}>
                <span className="flex flex-wrap items-center gap-2">
                  {question}
                  {saved !== undefined ? (
                    <Badge tone="gold">Saved</Badge>
                  ) : null}
                </span>
                <textarea
                  className={textareaClass}
                  value={answers[question] ?? ""}
                  onChange={(e) =>
                    setAnswers({ ...answers, [question]: e.target.value })
                  }
                  placeholder="A sentence or two is plenty."
                />
                {edited ? (
                  <span className={hintClass}>
                    Already-saved answers can&apos;t be edited yet — the
                    original answer stays. You can refine matches from the
                    dashboard.
                  </span>
                ) : null}
              </label>
            );
          })}
          <p className={hintClass}>
            Optional — you can answer later and re-rank from your dashboard.
          </p>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Budget min ($ per post)
            <input
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={form.budgetMin}
              onChange={(e) => setForm({ ...form, budgetMin: e.target.value })}
              placeholder="100"
            />
          </label>
          <label className={labelClass}>
            Budget max ($ per post)
            <input
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={form.budgetMax}
              onChange={(e) => setForm({ ...form, budgetMax: e.target.value })}
              placeholder="500"
            />
          </label>
          {!budgetRangeValid() ? (
            <p className={`${hintClass} sm:col-span-2`}>
              Enter whole, non-negative numbers — max must be at least the
              minimum.
            </p>
          ) : null}
          <p className={`${hintClass} sm:col-span-2`}>
            Optional. Leave blank if you&apos;d rather discuss it later.
          </p>
        </div>
      ) : null}

      {step === 4 ? (
        <>
          <WizardSummary
            items={[
              { label: "Business", value: form.name },
              { label: "Category", value: form.category },
              { label: "City", value: form.city },
              { label: "Instagram", value: form.igHandle },
              { label: "TikTok", value: form.tiktokHandle },
              { label: "Website", value: form.websiteUrl },
              { label: "Google Maps", value: form.mapsUrl },
              {
                label: "Budget",
                value:
                  form.budgetMin.trim() || form.budgetMax.trim()
                    ? `${form.budgetMin.trim() || "0"} – ${
                        form.budgetMax.trim() || "?"
                      } ($/post)`
                    : "",
              },
            ]}
          />

          <div className="rounded-chunky border-ink shadow-brutal-sm border-2 bg-bright-snow p-4">
            <p className="text-cool-sky-300 text-[0.65rem] font-black tracking-[0.14em] uppercase">
              What you need
            </p>
            <dl className="mt-2 flex flex-col gap-2">
              {QUESTIONS.map((question) => (
                <div key={question}>
                  <dt className="text-ink text-sm font-bold">{question}</dt>
                  <dd className="text-cool-sky-200 text-sm">
                    {answers[question]?.trim() || "Not answered yet."}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <p className={hintClass}>
            Finishing queues discovery. We&apos;ll scrape, summarise and rank
            local creators — on-platform creators first.
          </p>
        </>
      ) : null}
    </Wizard>
  );
}
