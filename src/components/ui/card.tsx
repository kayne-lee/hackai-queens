import type { HTMLAttributes } from "react";

import { cn } from "~/lib/utils";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** Smaller hard shadow, for dense lists and nested surfaces. */
  compact?: boolean;
};

/**
 * The primary surface: flat bright-snow panel, 2px ink border, chunky radius
 * and a hard offset shadow. One element, so layout classes (`flex`, `grid`,
 * padding) go straight on `className`.
 */
export function Card({ className, compact = false, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-chunky border-ink bg-bright-snow text-ink border-2",
        compact ? "shadow-brutal-sm" : "shadow-brutal",
        className,
      )}
      {...props}
    />
  );
}
