"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { BrandPlanChat } from "~/components/creator/brand-plan-chat";
import {
  Wizard,
  fieldClass,
  hintClass,
  labelClass,
  type WizardStep,
} from "~/components/onboarding/wizard";
import { PageLoader, ScrapeProgress } from "~/components/ui/loaders";
import { api } from "~/trpc/react";

/** Small live strip showing the background video import's real progress. */
function ImportProgress({
  visible,
  status,
  latest,
}: {
  visible: boolean;
  status?: string;
  latest?: { label: string; done?: number; total?: number };
}) {
  if (!visible) return null;
  const done = latest?.done;
  const total = latest?.total;
  const hasCount =
    typeof done === "number" && typeof total === "number" && total > 0;
  const value =
    status === "DONE"
      ? 100
      : hasCount
        ? Math.round((done / total) * 100)
        : undefined;
  const label =
    status === "DONE"
      ? "Your videos are in your portfolio"
      : status === "FAILED"
        ? "Video import stopped"
        : (latest?.label ?? "Importing your latest TikTok videos");
  const meta =
    status === "DONE"
      ? total
        ? `${total} videos imported`
        : "Done"
      : status === "FAILED"
        ? "Failed"
        : hasCount
          ? `${done} / ${total} videos`
          : "Working";
  return <ScrapeProgress step={label} value={value} meta={meta} />;
}

/**
 * Three-step onboarding: TikTok handle → preferred name (+ optional city) →
 * plan chat with Nova. The 100-video import runs in the background the whole
 * time; finishing is gated on a saved plan and a successful import.
 */
export function CreatorOnboardingForm() {
  const router = useRouter();
  const utils = api.useUtils();
  const { data, isLoading } = api.creator.getProfile.useQuery();

  const updateProfile = api.creator.updateProfile.useMutation();
  const startOnboarding = api.creator.startTikTokOnboarding.useMutation();
  const cities = api.creator.discoveryCities.useQuery();

  const [step, setStep] = useState(0);
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [cityKey, setCityKey] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [planApproved, setPlanApproved] = useState(false);

  const hydrated = useRef(false);

  /** Hydrate once from the server so invalidations don't clobber edits. */
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
    setHandle(data.handleTiktok ?? "");
    setName(data.name ?? "");
    setPlanApproved(Boolean(data.brandPlan));
    // Resuming: a handle means they've already started, so pick up at the plan.
    setStep(data.handleTiktok ? 2 : 0);
  }, [data]);

  // Poll the background import until it finishes or fails.
  const importStatus = api.creator.tiktokImportStatus.useQuery(
    { jobId: jobId ?? "" },
    {
      enabled: Boolean(jobId),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === "DONE" || status === "FAILED" ? false : 2000;
      },
    },
  );

  const status = importStatus.data?.status;
  const importFailed = status === "FAILED";
  const importSatisfied = !jobId || status === "DONE";
  const latestStep = importStatus.data?.steps.slice(-1)[0];

  async function onHandleNext() {
    const value = handle.trim().replace(/^@/, "");
    if (!value) return;
    const res = await startOnboarding.mutateAsync({ handle: value });
    setJobId(res.jobId);
    setHandle(`@${value}`);
    if (!name.trim() && res.displayName) setName(res.displayName);
    await utils.creator.getProfile.invalidate();
  }

  async function onNameNext() {
    const chosen = cities.data?.find((city) => city.key === cityKey);
    await updateProfile.mutateAsync({
      name: name.trim() || undefined,
      ...(chosen ? { city: `${chosen.name}, ${chosen.region}` } : {}),
    });
    await utils.creator.getProfile.invalidate();
  }

  async function retryImport() {
    const trimmed = handle.trim();
    const value = trimmed ? trimmed : (data?.handleTiktok ?? "");
    if (!value) return;
    const res = await startOnboarding.mutateAsync({ handle: value });
    setJobId(res.jobId);
    await utils.creator.getProfile.invalidate();
  }

  const steps: WizardStep[] = [
    {
      id: "tiktok",
      title: "Your TikTok",
      description:
        "Enter your handle. We read your bio and pull in your latest 100 videos while you keep going.",
      isValid: () => handle.trim().length > 0,
      onNext: onHandleNext,
    },
    {
      id: "name",
      title: "What should we call you?",
      description:
        "Nothing else to type — your bio and stats come from TikTok. Pick a city if you want local brand ideas now (optional).",
      isValid: () => name.trim().length > 0,
      onNext: onNameNext,
    },
    {
      id: "plan",
      title: "Your plan",
      description:
        "Nova uses your TikTok bio to find the community and vertical you want to grow in.",
      isValid: () => planApproved && importSatisfied,
      hint: !planApproved
        ? "Approve Nova's plan to finish."
        : importFailed
          ? "Your video import failed. Retry it above to finish."
          : "Importing your videos — hang tight.",
    },
  ];

  async function onComplete() {
    await utils.creator.getProfile.invalidate();
    router.push("/creator");
  }

  if (isLoading) {
    return <PageLoader label="Loading your profile…" />;
  }

  return (
    <Wizard
      current={step}
      onStepChange={setStep}
      steps={steps}
      onComplete={onComplete}
      eyebrow="Creator onboarding"
      completeLabel="Finish & Go to Dashboard"
    >
      {step === 0 ? (
        <>
          <label className={labelClass}>
            TikTok handle
            <input
              className={fieldClass}
              placeholder="@yourhandle"
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <p className={hintClass}>
            Just the handle — we fill in your bio, stats and videos from TikTok.
          </p>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <label className={labelClass}>
            Name
            <input
              className={fieldClass}
              placeholder="What should we call you?"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
            />
          </label>
          <label className={labelClass}>
            City (optional)
            <select
              className={fieldClass}
              value={cityKey}
              onChange={(event) => setCityKey(event.target.value)}
            >
              <option value="">
                {data?.city ? `Keep ${data.city}` : "Skip for now"}
              </option>
              {(cities.data ?? []).map((city) => (
                <option key={city.key} value={city.key}>
                  {city.name}, {city.region}
                </option>
              ))}
            </select>
          </label>
          <ImportProgress
            visible={Boolean(jobId)}
            status={status}
            latest={latestStep}
          />
          <p className={hintClass}>
            We only run local-brand discovery for the cities above. You can add
            or change it later.
          </p>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <BrandPlanChat
            initialPlan={data?.brandPlan ?? ""}
            onboarding
            onSaved={() => setPlanApproved(true)}
          />
          <ImportProgress
            visible={Boolean(jobId)}
            status={status}
            latest={latestStep}
          />
          {importFailed ? (
            <p className="rounded-chunky border-ink shadow-brutal-sm bg-rose-kiss-900 text-rose-kiss-200 border-2 px-3 py-2 text-sm font-medium">
              We couldn&apos;t import your videos.{" "}
              <button
                type="button"
                onClick={() => void retryImport()}
                disabled={startOnboarding.isPending}
                className="underline decoration-2 underline-offset-2 disabled:opacity-60"
              >
                Retry import
              </button>
            </p>
          ) : null}
        </>
      ) : null}
    </Wizard>
  );
}
