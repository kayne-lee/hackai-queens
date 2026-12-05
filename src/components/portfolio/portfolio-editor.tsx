"use client";

import { useEffect, useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import type { PortfolioSection, PortfolioTheme } from "~/lib/json";
import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border-2 border-ink bg-white px-3 py-2 text-sm font-medium text-ink shadow-brutal-sm outline-none transition placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40";

const SECTION_TYPES: PortfolioSection["type"][] = [
  "about",
  "videos",
  "stats",
  "brands",
  "testimonials",
  "contact",
  "custom",
];

const PALETTES = [
  { key: "cool_sky", background: "#deeefa", foreground: "#082338", accent: "#5aa9e6" },
  { key: "sky_blue", background: "#e6f4fe", foreground: "#042d48", accent: "#7fc8f8" },
  { key: "royal_gold", background: "#fffade", foreground: "#453a00", accent: "#ffe45e" },
  { key: "rose_kiss", background: "#ffdfe9", foreground: "#460015", accent: "#ff6392" },
];

export function PortfolioEditor({ id }: { id: string }) {
  const utils = api.useUtils();
  const { data, isLoading } = api.portfolio.getById.useQuery({ id });
  const update = api.portfolio.update.useMutation({
    onSuccess: () => void utils.portfolio.getById.invalidate({ id }),
  });

  const [title, setTitle] = useState("");
  const [templateId, setTemplateId] = useState("classic");
  const [theme, setTheme] = useState<PortfolioTheme>({});
  const [sections, setSections] = useState<PortfolioSection[]>([]);

  useEffect(() => {
    if (!data) return;
    setTitle(data.title ?? "");
    setTemplateId(data.templateId);
    setTheme(data.theme);
    setSections(data.sections);
  }, [data]);

  function move(index: number, direction: -1 | 1) {
    setSections((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      const a = next[index];
      const b = next[target];
      if (!a || !b) return current;
      next[index] = b;
      next[target] = a;
      return next;
    });
  }

  if (isLoading) return <p className="text-cool-sky-200">Loading…</p>;
  if (!data) return <p className="text-cool-sky-200">Portfolio not found.</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <GlassCard brutal className="p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-black text-ink">Design</h2>
          <BrutalButton
            href={`/p/${data.slug}`}
            target="_blank"
            variant="ghost"
            size="sm"
          >
            Preview
          </BrutalButton>
        </div>

        <label className="mt-4 flex flex-col gap-1.5 text-sm font-bold text-ink">
          Title
          <input
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label className="mt-3 flex flex-col gap-1.5 text-sm font-bold text-ink">
          Template
          <select
            className={inputClass}
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            <option value="classic">Classic</option>
            <option value="bold">Bold</option>
            <option value="minimal">Minimal</option>
          </select>
        </label>

        <div className="mt-4">
          <p className="text-sm font-bold text-ink">Palette</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PALETTES.map((palette) => (
              <button
                key={palette.key}
                type="button"
                onClick={() =>
                  setTheme({
                    ...theme,
                    background: palette.background,
                    foreground: palette.foreground,
                    accent: palette.accent,
                    palette: palette.key,
                  })
                }
                className="flex items-center gap-2 rounded-lg border-2 border-ink bg-bright-snow px-3 py-1.5 text-xs font-bold text-ink shadow-brutal-sm transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
              >
                <span
                  className="h-4 w-4 rounded-full border border-ink"
                  style={{ backgroundColor: palette.accent }}
                />
                {palette.key.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(["background", "foreground", "accent"] as const).map((key) => (
            <label
              key={key}
              className="flex flex-col gap-1 text-xs font-bold text-ink"
            >
              {key}
              <input
                type="color"
                className="h-9 w-full rounded-lg border-2 border-ink"
                value={(theme[key] as string) ?? "#ffffff"}
                onChange={(e) => setTheme({ ...theme, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-2">
          <BrutalButton
            type="button"
            variant="primary"
            onClick={() =>
              update.mutate({ id, title, templateId, theme, sections })
            }
            disabled={update.isPending}
          >
            {update.isPending ? "Saving…" : "Save"}
          </BrutalButton>
          {update.isSuccess ? (
            <span className="text-sm font-medium text-cool-sky-300">Saved.</span>
          ) : null}
        </div>
      </GlassCard>

      <GlassCard brutal className="p-6">
        <h2 className="text-lg font-black text-ink">Sections</h2>
        <div className="mt-3 flex flex-col gap-3">
          {sections.map((section, index) => (
            <div
              key={section.id}
              className="rounded-xl border-2 border-ink bg-white/80 p-3 shadow-brutal-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-cool-sky-300">
                  {section.type}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => move(index, -1)}
                    aria-label="Move section up"
                    className="rounded border-2 border-ink bg-bright-snow px-1.5 text-ink hover:bg-cool-sky-900"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, 1)}
                    aria-label="Move section down"
                    className="rounded border-2 border-ink bg-bright-snow px-1.5 text-ink hover:bg-cool-sky-900"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSections((current) =>
                        current.filter((s) => s.id !== section.id),
                      )
                    }
                    aria-label="Remove section"
                    className="rounded border-2 border-ink bg-bright-snow px-1.5 text-rose-kiss-300 hover:bg-rose-kiss-900"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <input
                className={`${inputClass} mt-2`}
                value={section.title ?? ""}
                placeholder="Section title"
                onChange={(e) =>
                  setSections((current) =>
                    current.map((s) =>
                      s.id === section.id ? { ...s, title: e.target.value } : s,
                    ),
                  )
                }
              />
              {section.type !== "videos" ? (
                <textarea
                  className={`${inputClass} mt-2 min-h-16`}
                  value={section.body ?? ""}
                  placeholder="Section body"
                  onChange={(e) =>
                    setSections((current) =>
                      current.map((s) =>
                        s.id === section.id ? { ...s, body: e.target.value } : s,
                      ),
                    )
                  }
                />
              ) : (
                <p className="mt-2 text-xs text-cool-sky-300">
                  {section.itemIds?.length ?? 0} work items shown
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SECTION_TYPES.map((type) => (
            <BrutalButton
              key={type}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setSections((current) => [
                  ...current,
                  {
                    id: crypto.randomUUID(),
                    type,
                    title: type.charAt(0).toUpperCase() + type.slice(1),
                    body: type === "videos" ? undefined : "",
                  },
                ])
              }
            >
              + {type}
            </BrutalButton>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
