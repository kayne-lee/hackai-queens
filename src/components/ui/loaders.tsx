import type { CSSProperties } from "react";

import { cn } from "~/lib/utils";

/**
 * React versions of the Creator Circle loaders (Figma "Creator Circle —
 * Loaders"; styles in src/styles/loaders.css, a copy of
 * public/brand/loaders/loaders.css, demo at /brand/loaders/index.html).
 *
 * | Loader          | Use it for                                   |
 * |-----------------|----------------------------------------------|
 * | PageLoader      | a whole route/page loading                   |
 * | MarkSpinner     | small inline waits                           |
 * | ThinkingBlocks  | "thinking": generating, matching, the coach  |
 * | ScrapeProgress  | long jobs with steps (scrapes, discovery)    |
 * | SkeletonCard    | lists/cards while a query loads              |
 * | BusyDots        | inside a pressed button (see BrutalButton)   |
 *
 * Reduced motion is handled at the bottom of loaders.css.
 */

// Arc paths from public/brand/mark.svg (viewBox 0 0 136 136).
const ARC_A =
  "M0.5 80.5H26A58 58 0 0 0 84 22.5V4.5H56V22.5A30 30 0 0 1 26 52.5H0.5Z";
const ARC_B =
  "M135.5 55.5H109A58 58 0 0 0 51 113.5V131.5H79V113.5A30 30 0 0 1 109 83.5H135.5Z";

/** 01 · Arcs breathe apart and snap back, with a label. */
export function PageLoader({
  label = "Finding your circle…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[50vh] items-center justify-center px-4 py-16",
        className,
      )}
    >
      <div className="cc-page-loader" role="status">
        <svg className="cc-mark" viewBox="0 0 136 136" aria-hidden="true">
          <g className="cc-arc-a">
            <path
              d={ARC_A}
              className="cc-shadow"
              transform="translate(4.8 4.8)"
            />
            <path d={ARC_A} className="cc-fill" fill="#5aa9e6" />
          </g>
          <g className="cc-arc-b">
            <path
              d={ARC_B}
              className="cc-shadow"
              transform="translate(4.8 4.8)"
            />
            <path d={ARC_B} className="cc-fill" fill="#ff6392" />
          </g>
        </svg>
        <span>{label}</span>
      </div>
    </div>
  );
}

/** 02 · The mark turning in quarter steps. */
export function MarkSpinner({
  size = 40,
  label = "Loading",
  className,
}: {
  size?: number;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      className={cn("cc-spinner shrink-0", className)}
      viewBox="0 0 136 136"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      role="status"
      aria-label={label}
    >
      <path d={ARC_A} className="cc-fill" fill="#5aa9e6" />
      <path d={ARC_B} className="cc-fill" fill="#ff6392" />
    </svg>
  );
}

/** A spinner with a short line of text next to it, for inline waits. */
export function InlineLoader({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "text-cool-sky-200 flex items-center gap-3 text-sm font-bold",
        className,
      )}
    >
      <MarkSpinner size={28} label={label} />
      <span aria-hidden>{label}</span>
    </div>
  );
}

/** 03 · Three blocks hopping in turn, with an optional caption. */
export function ThinkingBlocks({
  label = "Thinking",
  caption,
  small = false,
  className,
}: {
  label?: string;
  caption?: string;
  /** Half-size blocks for tight spots (e.g. a chat bubble). */
  small?: boolean;
  className?: string;
}) {
  return (
    // Blocks rest on the box's bottom edge with a hard shadow below it, so the
    // caption needs more room than a normal gap to not crowd them.
    <div
      className={cn(
        "flex flex-col items-center",
        small ? "gap-3" : "gap-7",
        className,
      )}
    >
      <div
        className={cn("cc-blocks", small && "cc-blocks--sm")}
        role="status"
        aria-label={label}
      >
        <span />
        <span />
        <span />
      </div>
      {caption ? (
        <p className="text-cool-sky-200 text-sm font-bold">{caption}</p>
      ) : null}
    </div>
  );
}

/** 04 · Step pill + chunky bar. Omit `value` for an indeterminate fill. */
export function ScrapeProgress({
  step,
  value,
  meta,
  className,
}: {
  step: string;
  value?: number;
  meta?: string;
  className?: string;
}) {
  const indeterminate = value === undefined;
  return (
    <div
      className={cn(
        "cc-progress",
        indeterminate && "cc-progress--indeterminate",
        className,
      )}
      role="progressbar"
      aria-label={step}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span className="cc-progress__step">{step}</span>
      <div className="cc-progress__track">
        <div
          className="cc-progress__bar"
          style={{ "--value": value ?? 0 } as CSSProperties}
        />
      </div>
      {meta ? <span className="cc-progress__meta">{meta}</span> : null}
    </div>
  );
}

/** 05 · A shimmering placeholder card. */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      className={cn("cc-skeleton cc-skeleton--fill", className)}
      aria-hidden="true"
    >
      <i className="cc-sk-avatar" />
      <div className="cc-sk-lines">
        <i style={{ width: "80%", height: 18 }} />
        <i style={{ width: "55%" }} />
      </div>
      <i className="cc-sk-tag" />
      <div className="cc-sk-body">
        <i />
        <i style={{ width: "65%" }} />
      </div>
    </div>
  );
}

/** A labelled grid/stack of skeleton cards for a loading list. */
export function SkeletonList({
  count = 3,
  label = "Loading",
  className,
}: {
  count?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn("grid gap-4", className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

/** 06 · Hopping dots, sized for a button label. */
export function BusyDots({ className }: { className?: string }) {
  return (
    <span
      className={cn("cc-busy-dots cc-busy-dots--em", className)}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
    </span>
  );
}
