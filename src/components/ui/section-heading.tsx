import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

export type SectionHeadingProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  align?: "left" | "center";
  className?: string;
};

/**
 * Consistent page heading: short uppercase eyebrow, bold ink title, muted
 * subtitle, and an optional right-aligned action (server-component friendly).
 */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  action,
  align = "left",
  className,
}: SectionHeadingProps) {
  const centered = align === "center";

  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        centered && "items-center text-center",
        className,
      )}
    >
      <div
        className={cn(
          "flex w-full flex-col gap-4",
          centered
            ? "items-center"
            : "sm:flex-row sm:items-end sm:justify-between",
        )}
      >
        <div>
          {eyebrow ? (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-rose-kiss-300">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">
            {title}
          </h1>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {subtitle ? (
        <p className="max-w-2xl text-base leading-relaxed text-cool-sky-200">
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}
