"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { PortfolioSection, PortfolioTheme } from "~/lib/json";
import { api } from "~/trpc/react";

const inputClass =
  "w-full rounded-xl border border-cool-sky-800 bg-white px-3 py-2 text-sm text-cool-sky-100 outline-none focus:border-cool-sky-400";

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
      <section className="glass-surface rounded-3xl p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-cool-sky-100">Design</h2>
          <Link
            href={`/p/${data.slug}`}
            target="_blank"
            className="rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200 hover:bg-cool-sky-900"
          >
            Preview
          </Link>
        </div>

        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
          Title
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        <label className="mt-3 flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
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
          <p className="text-sm font-medium text-cool-sky-200">Palette</p>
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
                className="flex items-center gap-2 rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200"
              >
                <span
                  className="h-4 w-4 rounded-full"
                  style={{ backgroundColor: palette.accent }}
                />
                {palette.key.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(["background", "foreground", "accent"] as const).map((key) => (
            <label key={key} className="flex flex-col gap-1 text-xs font-medium text-cool-sky-200">
              {key}
              <input
                type="color"
                className="h-9 w-full rounded-lg border border-cool-sky-800"
                value={(theme[key] as string) ?? "#ffffff"}
                onChange={(e) => setTheme({ ...theme, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              update.mutate({ id, title, templateId, theme, sections })
            }
            disabled={update.isPending}
            className="rounded-full bg-cool-sky-500 px-5 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400 disabled:opacity-60"
          >
            {update.isPending ? "Saving…" : "Save"}
          </button>
          {update.isSuccess ? (
            <span className="text-sm text-cool-sky-300">Saved.</span>
          ) : null}
        </div>
      </section>

      <section className="glass-surface rounded-3xl p-6">
        <h2 className="text-lg font-semibold text-cool-sky-100">Sections</h2>
        <div className="mt-3 flex flex-col gap-3">
          {sections.map((section, index) => (
            <div key={section.id} className="rounded-2xl border border-cool-sky-900 bg-white/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-cool-sky-300">
                  {section.type}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => move(index, -1)}
                    className="rounded px-1.5 text-cool-sky-300 hover:bg-cool-sky-900"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, 1)}
                    className="rounded px-1.5 text-cool-sky-300 hover:bg-cool-sky-900"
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
                    className="rounded px-1.5 text-rose-kiss-400 hover:bg-rose-kiss-900"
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
            <button
              key={type}
              type="button"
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
              className="rounded-full border border-cool-sky-800 px-3 py-1.5 text-xs font-medium text-cool-sky-200 hover:bg-cool-sky-900"
            >
              + {type}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
