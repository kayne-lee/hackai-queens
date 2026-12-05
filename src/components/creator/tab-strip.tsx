"use client";

import type { KeyboardEvent, ReactNode } from "react";

import { cn } from "~/lib/utils";

export type TabStripItem<T extends string> = {
  id: T;
  label: string;
  /** Right-aligned value, e.g. a count or a spinner. */
  meta?: ReactNode;
  /** One short line under the label (hidden on mobile). */
  desc?: ReactNode;
};

/**
 * The creator app's one tab pattern: brutal snow tiles, the active one in
 * cool sky, real tab roles with arrow-key navigation and a rose focus ring.
 * Pair each tab with a panel whose id is `${idPrefix}-panel-${id}`.
 */
export function TabStrip<T extends string>({
  items,
  active,
  onSelect,
  idPrefix,
  label,
}: {
  items: Array<TabStripItem<T>>;
  active: T;
  onSelect: (id: T) => void;
  idPrefix: string;
  label: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : items.length - 1;
    const next = items[(index + step) % items.length];
    if (!next) return;
    onSelect(next.id);
    document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className="grid gap-2 sm:gap-3"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, index) => {
        const selected = active === item.id;
        return (
          <button
            key={item.id}
            id={`${idPrefix}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "rounded-chunky border-ink shadow-brutal focus-visible:outline-ink flex min-h-11 flex-col justify-center border-2 p-3 text-left transition-[transform,box-shadow,background-color] duration-100 focus-visible:outline-3 focus-visible:outline-offset-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none sm:p-4",
              selected ? "bg-cool-sky-500" : "bg-bright-snow hover:bg-cool-sky-900",
            )}
          >
            <span className="flex flex-col-reverse gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
              <span className="text-ink text-sm leading-tight font-black sm:text-lg">
                {item.label}
              </span>
              {item.meta !== undefined ? (
                <span className="text-ink text-2xl font-black tabular-nums">
                  {item.meta}
                </span>
              ) : null}
            </span>
            {item.desc ? (
              <span className="text-ink/70 mt-1 hidden text-sm font-medium sm:block">
                {item.desc}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
