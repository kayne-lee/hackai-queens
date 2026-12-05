import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

export type BadgeTone = "sky" | "gold" | "rose" | "ink" | "glass";

const TONES: Record<BadgeTone, string> = {
  sky: "bg-cool-sky-500 text-ink",
  gold: "bg-royal-gold-500 text-ink",
  rose: "bg-rose-kiss-500 text-ink",
  ink: "bg-ink text-bright-snow",
  glass: "bg-bright-snow text-ink",
};

export type BadgeProps = {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
};

/** Small brutalist label: 2px ink border, chunky corners, hard shadow. */
export function Badge({ children, tone = "sky", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border-2 border-ink px-2.5 py-1 text-xs font-bold uppercase tracking-wide shadow-brutal-sm",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
