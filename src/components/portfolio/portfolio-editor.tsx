"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  PortfolioView,
  type PortfolioItemView,
} from "~/components/portfolio/portfolio-view";
import {
  DeviceToggle,
  type PreviewDevice,
} from "~/components/portfolio/device-toggle";
import { VideoPicker } from "~/components/portfolio/video-picker";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass, labelClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import type {
  PortfolioMetric,
  PortfolioSection,
  PortfolioTheme,
} from "~/lib/json";
import { FONTS } from "~/lib/fonts";
import { PALETTE_LIST } from "~/lib/palettes";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const inputClass = fieldClass;

const SECTION_TYPES: PortfolioSection["type"][] = [
  "about",
  "videos",
  "stats",
  "brands",
  "testimonials",
  "contact",
  "custom",
];

const TYPE_NAMES: Record<PortfolioSection["type"], string> = {
  about: "About",
  videos: "Videos",
  stats: "Stats",
  charts: "Charts",
  brands: "Brands",
  testimonials: "Testimonials",
  contact: "Contact",
  custom: "Custom",
};

/** Swatches offered in the editor. "figma" is a legacy key only (not offered). */
const SWATCHES = PALETTE_LIST.filter((palette) => palette.key !== "figma");

const iconButton =
  "grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-ink/30 text-ink/70 transition-colors hover:border-ink hover:bg-cool-sky-900 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ink";

function GripIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4" fill="currentColor">
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

const TEXT_SECTIONS: PortfolioSection["type"][] = [
  "about",
  "stats",
  "brands",
  "testimonials",
  "contact",
  "custom",
];

function titleOf(section: PortfolioSection): string {
  const trimmed = section.title?.trim();
  if (trimmed) return trimmed;
  return TYPE_NAMES[section.type];
}

/** One draggable row in the section rail. */
function SortableSection({
  section,
  selected,
  onSelect,
  onRemove,
}: {
  section: PortfolioSection;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-2 rounded-xl border-2 border-ink bg-white px-2 py-1.5 text-sm shadow-brutal-sm",
        selected && "bg-cool-sky-900",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder section"
        className={cn(iconButton, "cursor-grab active:cursor-grabbing")}
      >
        <GripIcon />
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="min-h-9 min-w-0 flex-1 truncate rounded-lg px-1 text-left font-bold text-ink focus-visible:outline-3 focus-visible:outline-ink"
      >
        {titleOf(section)}
        {titleOf(section).toLowerCase() !== TYPE_NAMES[section.type].toLowerCase() ? (
          <span className="ml-1.5 text-xs font-medium text-cool-sky-300">
            {TYPE_NAMES[section.type]}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${titleOf(section)} section`}
        className={cn(iconButton, "text-rose-kiss-300 hover:bg-rose-kiss-900")}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** One draggable video inside the selected "videos"/"charts" section. */
function SortableVideoRow({
  item,
  onRemove,
}: {
  item: PortfolioItemView;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 rounded-lg border-2 border-ink bg-white px-2 py-1"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder video"
        className={cn(iconButton, "cursor-grab border-transparent active:cursor-grabbing")}
      >
        <GripIcon />
      </button>
      {item.thumbnailUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.thumbnailUrl}
          alt=""
          className="h-8 w-6 rounded object-cover"
        />
      ) : (
        <span className="grid h-8 w-6 place-items-center rounded bg-cool-sky-900 text-[9px] font-bold">
          {item.type}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink">
        {item.title ?? item.url}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove video from section"
        className={cn(iconButton, "border-transparent text-rose-kiss-300 hover:bg-rose-kiss-900")}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

export function PortfolioEditor({ id }: { id: string }) {
  const utils = api.useUtils();
  const { data, isLoading } = api.portfolio.getById.useQuery({ id });
  const update = api.portfolio.update.useMutation({
    onSuccess: () => void utils.portfolio.list.invalidate(),
  });

  const [title, setTitle] = useState("");
  const [templateId, setTemplateId] = useState("classic");
  const [theme, setTheme] = useState<PortfolioTheme>({});
  const [sections, setSections] = useState<PortfolioSection[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [newType, setNewType] = useState<PortfolioSection["type"]>("about");

  const hydrated = useRef(false);
  const savedSnapshot = useRef("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Hydrate local editor state once.
  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
    // Performance/charts are hidden for now; drop any saved charts section.
    const visible = data.sections.filter((section) => section.type !== "charts");
    setTitle(data.title ?? "");
    setTemplateId(data.templateId);
    setTheme(data.theme);
    setSections(visible);
    setSelectedId(visible[0]?.id ?? null);
    savedSnapshot.current = JSON.stringify({
      title: data.title ?? "",
      templateId: data.templateId,
      theme: data.theme,
      sections: visible,
    });
  }, [data]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const videoItems = useMemo(
    () => items.filter((item) => item.type === "VIDEO"),
    [items],
  );

  // Debounced autosave (Wix-like): persist shortly after any change.
  useEffect(() => {
    if (!hydrated.current) return;
    const snapshot = JSON.stringify({ title, templateId, theme, sections });
    if (snapshot === savedSnapshot.current) return;
    const timer = setTimeout(() => {
      savedSnapshot.current = snapshot;
      update.mutate(
        { id, title, templateId, theme, sections },
        { onSuccess: () => setSavedAt(Date.now()) },
      );
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, templateId, theme, sections, id]);

  if (isLoading) return <p className="text-cool-sky-200">Loading editor…</p>;
  if (!data) return <p className="text-cool-sky-200">Portfolio not found.</p>;

  const selected = sections.find((section) => section.id === selectedId) ?? null;

  function patchSection(patch: Partial<PortfolioSection>) {
    setSections((current) =>
      current.map((section) =>
        section.id === selectedId ? { ...section, ...patch } : section,
      ),
    );
  }

  function reorderSections(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setSections((current) => {
      const from = current.findIndex((section) => section.id === active.id);
      const to = current.findIndex((section) => section.id === over.id);
      return from < 0 || to < 0 ? current : arrayMove(current, from, to);
    });
  }

  function reorderVideos(event: DragEndEvent) {
    if (!selected) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = selected.itemIds ?? [];
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    patchSection({ itemIds: arrayMove(ids, from, to) });
  }

  function addSection(type: PortfolioSection["type"]) {
    const defaultIds = videoItems.slice(0, 10).map((item) => item.id);
    const section: PortfolioSection = {
      id: crypto.randomUUID(),
      type,
      title: TYPE_NAMES[type],
      ...(type === "videos" || type === "charts"
        ? { itemIds: defaultIds }
        : type === "stats"
          ? { body: "", metrics: [] }
          : { body: "" }),
    };
    setSections((current) => [...current, section]);
    setSelectedId(section.id);
  }

  function removeSection(sectionId: string) {
    setSections((current) => current.filter((section) => section.id !== sectionId));
    if (selectedId === sectionId) setSelectedId(null);
  }

  function removeVideoFromSection(itemId: string) {
    patchSection({ itemIds: (selected?.itemIds ?? []).filter((v) => v !== itemId) });
  }

  function setMetric(index: number, patch: Partial<PortfolioMetric>) {
    const metrics = selected?.metrics ?? [];
    patchSection({
      metrics: metrics.map((metric, i) =>
        i === index ? { ...metric, ...patch } : metric,
      ),
    });
  }

  function addMetric() {
    patchSection({
      metrics: [...(selected?.metrics ?? []), { label: "Metric", value: "—" }],
    });
  }

  function removeMetric(index: number) {
    patchSection({
      metrics: (selected?.metrics ?? []).filter((_, i) => i !== index),
    });
  }

  const savedLabel = update.isPending
    ? "Saving…"
    : savedAt
      ? "Saved"
      : "Saved";

  const sectionIds = (selected?.itemIds ?? [])
    .map((itemId) => items.find((item) => item.id === itemId))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="flex flex-col gap-4">
      {/* Top bar */}
      <div className="sticky top-20 z-30 flex flex-wrap items-center gap-3 rounded-chunky border-2 border-ink bg-bright-snow px-4 py-3 shadow-brutal">
        <input
          className={`${inputClass} max-w-xs flex-1 font-black`}
          value={title}
          placeholder="Portfolio title"
          aria-label="Portfolio title"
          onChange={(event) => setTitle(event.target.value)}
        />
        <select
          className={`${inputClass} max-w-[9rem]`}
          value={templateId === "figma" ? "studio" : templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          aria-label="Template"
        >
          <option value="classic">Brutalist</option>
          <option value="studio">Studio</option>
          <option value="editorial">Editorial</option>
        </select>
        <div
          role="group"
          aria-label="Colors"
          className="flex flex-wrap items-center gap-1.5"
        >
          {SWATCHES.map((palette) => (
            <button
              key={palette.key}
              type="button"
              aria-label={palette.name}
              aria-pressed={theme.palette === palette.key}
              title={palette.name}
              onClick={() =>
                setTheme({
                  ...theme,
                  background: palette.background,
                  foreground: palette.foreground,
                  accent: palette.accent,
                  surface: palette.surface,
                  muted: palette.muted,
                  accent2: palette.accent2,
                  accentSoft: palette.accentSoft,
                  border: palette.border,
                  palette: palette.key,
                  ...(palette.font ? { font: palette.font } : {}),
                })
              }
              className={cn(
                "h-8 w-8 rounded-full border-2 border-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink",
                theme.palette === palette.key && "ring-2 ring-ink ring-offset-1",
              )}
              // Background + accent split, so palettes that share an accent
              // (Rose kiss vs. the dark Midnight) don't look identical.
              style={{
                background: `linear-gradient(135deg, ${palette.background} 50%, ${palette.accent} 50%)`,
              }}
            />
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <span>Font</span>
          <select
            className={`${inputClass} max-w-[10rem]`}
            value={theme.font ?? "geist"}
            onChange={(event) =>
              setTheme({ ...theme, font: event.target.value })
            }
          >
            {FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.name}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-bold text-cool-sky-300">{savedLabel}</span>
          <BrutalButton
            href={`/p/${data.slug}`}
            target="_blank"
            variant="ghost"
            size="sm"
          >
            Open Published Page
          </BrutalButton>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        {/* Left rail */}
        <div className="flex flex-col gap-3">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-ink">Sections</h2>
              <span className="text-xs font-bold text-cool-sky-300">
                Drag to reorder
              </span>
            </div>
            <div className="mt-3 flex flex-col gap-2">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={reorderSections}
              >
                <SortableContext
                  items={sections.map((section) => section.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {sections.map((section) => (
                    <SortableSection
                      key={section.id}
                      section={section}
                      selected={section.id === selectedId}
                      onSelect={() => setSelectedId(section.id)}
                      onRemove={() => removeSection(section.id)}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <select
                className={`${inputClass} flex-1`}
                value={newType}
                onChange={(event) =>
                  setNewType(event.target.value as PortfolioSection["type"])
                }
                aria-label="Section type to add"
              >
                {SECTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_NAMES[type]}
                  </option>
                ))}
              </select>
              <BrutalButton
                type="button"
                variant="ghost"
                onClick={() => addSection(newType)}
              >
                Add Section
              </BrutalButton>
            </div>
          </Card>

          {selected ? (
            <Card className="flex flex-col gap-3 p-4">
              <h2 className="text-lg font-black text-ink">
                Edit {TYPE_NAMES[selected.type]}
              </h2>

              <label className={labelClass}>
                Title
                <input
                  className={inputClass}
                  value={selected.title ?? ""}
                  onChange={(event) => patchSection({ title: event.target.value })}
                />
              </label>

              {TEXT_SECTIONS.includes(selected.type) &&
              selected.type !== "stats" ? (
                <label className={labelClass}>
                  Body
                  <textarea
                    className={`${inputClass} min-h-24`}
                    value={selected.body ?? ""}
                    onChange={(event) =>
                      patchSection({ body: event.target.value })
                    }
                  />
                </label>
              ) : null}

              {selected.type === "stats" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-bold text-ink">
                    Metric tiles
                  </p>
                  {(selected.metrics ?? []).map((metric, index) => (
                    <div key={index} className="flex items-center gap-1.5">
                      <input
                        className={`${inputClass} py-1`}
                        aria-label="Metric label"
                        value={metric.label}
                        onChange={(event) =>
                          setMetric(index, { label: event.target.value })
                        }
                      />
                      <input
                        className={`${inputClass} w-24 py-1`}
                        aria-label="Metric value"
                        value={metric.value}
                        onChange={(event) =>
                          setMetric(index, { value: event.target.value })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => removeMetric(index)}
                        aria-label={`Remove ${metric.label || "metric"}`}
                        className={cn(iconButton, "text-rose-kiss-300 hover:bg-rose-kiss-900")}
                      >
                        <CloseIcon />
                      </button>
                    </div>
                  ))}
                  <BrutalButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={addMetric}
                    className="w-fit"
                  >
                    Add Metric
                  </BrutalButton>
                  <label className={cn(labelClass, "mt-1")}>
                    Caption (optional)
                    <textarea
                      className={`${inputClass} min-h-16`}
                      value={selected.body ?? ""}
                      onChange={(event) =>
                        patchSection({ body: event.target.value })
                      }
                    />
                  </label>
                </div>
              ) : null}

              {selected.type === "charts" ? (
                <p className="text-xs font-medium text-cool-sky-300">
                  Charts are generated from the cached views, likes and shares of
                  the videos below.
                </p>
              ) : null}

              {selected.type === "videos" || selected.type === "charts" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-bold text-ink">
                    Videos ({sectionIds.length})
                  </p>
                  {sectionIds.length ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={reorderVideos}
                    >
                      <SortableContext
                        items={sectionIds.map((item) => item.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="flex flex-col gap-1.5">
                          {sectionIds.map((item) => (
                            <SortableVideoRow
                              key={item.id}
                              item={item}
                              onRemove={() => removeVideoFromSection(item.id)}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <p className="text-xs text-cool-sky-300">
                      No videos in this section. Add some below.
                    </p>
                  )}
                  <div className="mt-2 border-t-2 border-ink/10 pt-3">
                    <p className="text-sm font-bold text-ink">
                      Browse all videos
                    </p>
                    <div className="mt-2">
                      <VideoPicker
                        items={videoItems}
                        handle={data.creator.handleTiktok ?? data.creator.handleIg ?? undefined}
                        selectedIds={selected?.itemIds ?? []}
                        onChange={(ids) => patchSection({ itemIds: ids })}
                        searchPlaceholder="Search videos and tap to add…"
                      />
                    </div>
                  </div>
                </div>
              ) : null}
            </Card>
          ) : (
            <Card className="p-4">
              <p className="text-sm font-bold text-ink">
                Select a section to edit it.
              </p>
            </Card>
          )}
        </div>

        {/* Live canvas */}
        <div className="overflow-hidden rounded-chunky border-2 border-ink shadow-brutal">
          <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-bright-snow px-3 py-1.5">
            <span className="text-sm font-bold text-ink">
              Live preview
            </span>
            <div className="flex items-center gap-2">
              <DeviceToggle value={device} onChange={setDevice} />
              <span className="hidden text-xs font-bold text-cool-sky-300 sm:inline">
                /p/{data.slug}
              </span>
            </div>
          </div>
          <div className="max-h-[calc(100vh-12rem)] overflow-y-auto">
            <div className={device === "mobile" ? "mx-auto max-w-[390px] p-2" : ""}>
              <PortfolioView
                title={title}
                templateId={templateId}
                theme={theme}
                creator={data.creator}
                sections={sections}
                items={items}
                preview
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
