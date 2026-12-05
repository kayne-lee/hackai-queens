/* eslint-disable @next/next/no-img-element */
import { cn } from "~/lib/utils";

/**
 * Creator Circle brand constants + logo components.
 * Source assets live in `public/brand/` (see AGENTS.md §12). Always use these
 * rather than re-drawing the mark or typing the name by hand.
 */
export const BRAND = {
  name: "Creator Circle",
  tagline: "Turn your circle into brand deals.",
  promise: "Warm intros beat cold outreach",
  description:
    "Creator Circle turns your existing connections into warm intros to local brands, finds the businesses that already hire UGC creators, and builds a targeted portfolio for every pitch.",
} as const;

type MarkVariant = "color" | "flat" | "ink" | "white" | "dark";

const markSrc: Record<MarkVariant, string> = {
  color: "/brand/mark.svg", // two arcs with hard ink shadow (default)
  flat: "/brand/mark-flat.svg", // no outline/shadow, for small sizes
  ink: "/brand/mark-ink.svg",
  white: "/brand/mark-white.svg",
  dark: "/brand/mark-dark.svg",
};

/** The two-arc mark on its own. Decorative by default (pair with text). */
export function BrandMark({
  variant = "color",
  className,
  label,
}: {
  variant?: MarkVariant;
  className?: string;
  /** Set to give the mark an accessible name when it stands alone. */
  label?: string;
}) {
  return (
    <img
      src={markSrc[variant]}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      className={cn("h-8 w-8 shrink-0 select-none", className)}
      draggable={false}
    />
  );
}

/** Mark + wordmark on one line (`public/brand/horizontal*.svg`). */
export function BrandLockup({
  variant = "color",
  className,
}: {
  variant?: "color" | "flat" | "dark";
  className?: string;
}) {
  const src =
    variant === "flat"
      ? "/brand/horizontal-flat.svg"
      : variant === "dark"
        ? "/brand/horizontal-dark.svg"
        : "/brand/horizontal.svg";
  return (
    <img
      src={src}
      alt={BRAND.name}
      className={cn("h-9 w-auto select-none", className)}
      draggable={false}
    />
  );
}
