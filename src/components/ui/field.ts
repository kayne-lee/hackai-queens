import { cn } from "~/lib/utils";

/**
 * Shared neobrutalist form-field styling (inputs, selects, textareas): 2px
 * ink border, chunky radius, hard shadow, sky focus ring. Use these instead of
 * per-file class strings so every form in the app looks the same.
 */
export const fieldClass =
  "w-full rounded-chunky border-2 border-ink bg-white px-3 py-2.5 text-sm font-medium text-ink shadow-brutal-sm outline-none transition placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40 disabled:cursor-not-allowed disabled:bg-cool-sky-900 disabled:text-cool-sky-300";
export const textareaClass = cn(fieldClass, "min-h-24 resize-y");
export const labelClass = "flex flex-col gap-1.5 text-sm font-bold text-ink";
export const hintClass = "text-xs font-medium text-cool-sky-300";
