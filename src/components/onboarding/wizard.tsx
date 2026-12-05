"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { hintClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { cn } from "~/lib/utils";

// Form field styles live in ui/field; re-exported for existing imports.
export {
  fieldClass,
  hintClass,
  labelClass,
  textareaClass,
} from "~/components/ui/field";

export type WizardStep = {
  id: string;
  /** Short label shown in the numbered indicator. */
  title: string;
  /** One-line explanation shown above the step body. */
  description?: string;
  /** Marks the step as skippable (adds an "Optional" tag). */
  optional?: boolean;
  /**
   * Per-step validation. When it returns false the Next button is disabled and
   * a short hint asks the user to finish the required fields.
   */
  isValid?: () => boolean;
  /**
   * Custom hint shown above the Next button when the step is not valid.
   * Defaults to "Complete the required fields to continue."
   */
  hint?: string;
  /**
   * Persist progress for this step. Runs on Next/Finish; return `false` (or
   * throw) to stay on the step.
   */
  onNext?: () => boolean | void | Promise<boolean | void>;
};

export type WizardProps = {
  /** Controlled step index (0-based) so the parent owns form state. */
  current: number;
  onStepChange: (index: number) => void;
  steps: WizardStep[];
  /** Called by Finish (last step) after its `onNext` succeeds. */
  onComplete: () => void | Promise<void>;
  /** Step body for the current index. */
  children: ReactNode;
  /** Inline banner rendered above the nav (usually a `<WizardNotice>`). */
  notice?: ReactNode;
  nextLabel?: string;
  completeLabel?: string;
  backLabel?: string;
  className?: string;
  rootClassName?: string;
};

const NOTICE_TONES = {
  info: "bg-cool-sky-900 text-cool-sky-100",
  success: "bg-royal-gold-900 text-royal-gold-100",
  warn: "bg-royal-gold-900 text-royal-gold-100",
  error: "bg-rose-kiss-900 text-rose-kiss-200",
} as const;

export type WizardNoticeTone = keyof typeof NOTICE_TONES;

/** Small inline status banner with the same brutalist frame as the cards. */
export function WizardNotice({
  children,
  tone = "info",
  className,
}: {
  children: ReactNode;
  tone?: WizardNoticeTone;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-chunky border-ink shadow-brutal-sm border-2 px-3 py-2 text-sm font-medium",
        NOTICE_TONES[tone],
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Two-column review grid used by the final "Review" steps. */
export function WizardSummary({
  items,
  className,
}: {
  items: Array<{ label: string; value: ReactNode }>;
  className?: string;
}) {
  return (
    <dl className={cn("grid gap-3 sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-chunky border-ink shadow-brutal-sm bg-bright-snow min-w-0 border-2 px-3 py-2"
        >
          <dt className="text-cool-sky-200 text-xs font-bold">
            {item.label}
          </dt>
          <dd className="text-ink mt-0.5 text-sm font-semibold break-words">
            {item.value || "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Wizard({
  current,
  onStepChange,
  steps,
  onComplete,
  children,
  notice,
  nextLabel = "Next",
  completeLabel = "Finish",
  backLabel = "Back",
  className,
  rootClassName,
}: WizardProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const lastIndex = useRef(current);

  const total = steps.length;
  const index = Math.min(Math.max(current, 0), Math.max(total - 1, 0));
  const step = steps[index];
  const isLast = index === total - 1;
  const percent = total > 0 ? Math.round(((index + 1) / total) * 100) : 0;

  // Move focus to the new step's heading (not on first render) and clear any
  // stale error when the step changes.
  useEffect(() => {
    setError(null);
    if (lastIndex.current === current) return;
    lastIndex.current = current;
    headingRef.current?.focus({ preventScroll: true });
  }, [current]);

  if (!step) return null;

  const canAdvance = step.isValid?.() ?? true;

  async function goNext() {
    if (pending || !canAdvance) return;
    setError(null);
    setPending(true);
    try {
      const result = await step.onNext?.();
      if (result === false) return;
      if (isLast) {
        await onComplete();
      } else {
        onStepChange(index + 1);
      }
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  function goBack() {
    if (pending || index === 0) return;
    setError(null);
    onStepChange(index - 1);
  }

  return (
    <Card
      className={cn(
        "mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 sm:p-8",
        rootClassName,
        className,
      )}
    >
      <header className="flex flex-col gap-4">
        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}
          aria-valuetext={`Step ${index + 1} of ${total}`}
          className="border-ink h-3 w-full overflow-hidden rounded-md border-2 bg-white"
        >
          <div
            className={cn(
              "bg-cool-sky-500 border-ink h-full transition-[width] duration-300",
              percent < 100 && "border-r-2",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>

        <ol className="flex flex-wrap items-center gap-2">
          {steps.map((item, itemIndex) => {
            const done = itemIndex < index;
            const active = itemIndex === index;
            return (
              <li key={item.id}>
                <span
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "rounded-chunky border-ink shadow-brutal-sm inline-flex items-center gap-1.5 border-2 px-2 py-1 text-xs font-bold",
                    active && "bg-cool-sky-500 text-ink",
                    done && "bg-royal-gold-500 text-ink",
                    !active && !done && "text-cool-sky-300 bg-bright-snow",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "border-ink inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[0.65rem] font-black",
                      active && "text-ink bg-bright-snow",
                      done && "text-ink bg-bright-snow",
                      !active && !done && "bg-bright-snow text-cool-sky-300",
                    )}
                  >
                    {done ? (
                      <svg
                        viewBox="0 0 12 12"
                        width={12}
                        height={12}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M2.5 6.5 5 9l4.5-6" />
                      </svg>
                    ) : (
                      itemIndex + 1
                    )}
                  </span>
                  <span className="hidden sm:inline">{item.title}</span>
                  <span className="sr-only sm:hidden">{item.title}</span>
                  {done ? <span className="sr-only">(done)</span> : null}
                </span>
              </li>
            );
          })}
        </ol>

        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-ink text-2xl font-black tracking-tight outline-none sm:text-3xl"
            >
              {step.title}
            </h2>
            {step.optional ? <Badge tone="snow">Optional</Badge> : null}
          </div>
          {step.description ? (
            <p className="text-cool-sky-200 mt-1 text-sm leading-relaxed">
              {step.description}
            </p>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-4">{children}</div>

      {notice}
      {error ? <WizardNotice tone="error">{error}</WizardNotice> : null}

      <footer className="border-ink/10 flex flex-col gap-3 border-t-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <BrutalButton
          type="button"
          variant="ghost"
          onClick={goBack}
          disabled={index === 0 || pending}
        >
          {backLabel}
        </BrutalButton>

        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          {!canAdvance ? (
            <p className={cn(hintClass, "sm:text-right")}>
              {step.hint ?? "Complete the required fields to continue."}
            </p>
          ) : null}
          <BrutalButton
            type="button"
            variant={isLast ? "accent" : "primary"}
            onClick={() => void goNext()}
            busy={pending}
            disabled={!canAdvance}
            className="sm:min-w-36"
          >
            {pending
              ? isLast
                ? "Finishing"
                : "Saving"
              : isLast
                ? completeLabel
                : nextLabel}
          </BrutalButton>
        </div>
      </footer>
    </Card>
  );
}
