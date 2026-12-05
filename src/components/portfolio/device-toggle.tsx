"use client";

import { cn } from "~/lib/utils";

export type PreviewDevice = "desktop" | "mobile";

const OPTIONS: Array<{ value: PreviewDevice; label: string }> = [
  { value: "desktop", label: "Desktop" },
  { value: "mobile", label: "Mobile" },
];

/** Desktop / Mobile segmented control for the portfolio previews. */
export function DeviceToggle({
  value,
  onChange,
  className,
}: {
  value: PreviewDevice;
  onChange: (device: PreviewDevice) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Preview size"
      className={cn(
        "flex items-center gap-1 rounded-xl border-2 border-ink bg-white p-1",
        className,
      )}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "min-h-9 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ink",
            value === option.value
              ? "bg-ink text-white"
              : "text-ink hover:bg-cool-sky-900",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
