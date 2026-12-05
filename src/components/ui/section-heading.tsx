import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

export type SectionHeadingProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  align?: "left" | "center";
  className?: string;
};

/**
 * Consistent page heading: bold ink title, muted subtitle, and an optional
 * right-aligned action (server-component friendly). No eyebrow/kicker line:
 * the title stands on its own; put real metadata in the page body.
 */
export function SectionHeading({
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
          <h1 className="text-3xl font-black tracking-tight text-ink sm:text-4xl">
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
