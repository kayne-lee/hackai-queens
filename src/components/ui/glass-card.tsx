"use client";

import type { CSSProperties, ReactNode } from "react";

import {
  GlassPane,
  type GlassPaneProps,
} from "~/components/liquikit/glass/glass-pane";
import { cn } from "~/lib/utils";

export type GlassCardProps = Omit<
  GlassPaneProps,
  "ref" | "radius" | "className" | "children" | "style"
> & {
  children?: ReactNode;
  /** Applied to the inner content wrapper: layout, padding, type. */
  className?: string;
  /** Applied to the glass frame itself: width, margins, max-width. */
  rootClassName?: string;
  /** Chunky radius in px (or "capsule"). Defaults to 18px. */
  radius?: number | "capsule";
  /** Thick ink border + hard offset shadow on top of the glass. */
  brutal?: boolean;
  style?: CSSProperties;
};

/**
 * The primary surface treatment: a real LiquiKit `GlassPane` (refraction,
 * squish, light) wrapped with optional neobrutalist accents.
 *
 * `GlassPane` nests the caller's children inside `.glass-pane__content`, so
 * layout utilities (`flex`, `grid`, `gap`, …) go on an inner wrapper here;
 * otherwise they'd only affect the glass internals. `rootClassName` is there
 * for frame-level styles (e.g. `mx-auto max-w-6xl`).
 *
 * Drop it inside the app's `GlassProvider` (root layout does this) so the
 * glass has a scope and a backdrop to refract.
 */
export function GlassCard({
  children,
  className,
  rootClassName,
  radius = 18,
  brutal = false,
  style,
  ...props
}: GlassCardProps) {
  return (
    <GlassPane
      radius={radius}
      {...props}
      className={cn(
        // `.glass-card > .glass-pane__content` (globals.css) fills the frame,
        // and the inner div owns `flex-1`, so bottom-aligned content works.
        "glass-card w-full",
        brutal && "border-2 border-ink shadow-brutal",
        rootClassName,
      )}
      // `.glass-pane` is inline-block (unlayered LiquiKit CSS), so set the
      // display inline rather than relying on a Tailwind utility that loses.
      style={{ display: "flex", flexDirection: "column", ...style }}
    >
      <div className={cn("flex-1 p-6", className)}>{children}</div>
    </GlassPane>
  );
}
