import { cn } from "~/lib/utils";

/**
 * Shared neobrutalist form-field styling (inputs, selects, textareas): 2px
 * ink border, chunky radius, hard shadow, and the same ink focus outline as the buttons. Use these instead of
 * per-file class strings so every form in the app looks the same.
 */
export const fieldClass =
  "w-full rounded-chunky border-2 border-ink bg-white px-3 py-2.5 text-sm font-medium text-ink shadow-brutal-sm transition placeholder:text-ink/40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:bg-cool-sky-900 disabled:text-cool-sky-300";
export const textareaClass = cn(fieldClass, "min-h-24 resize-y");
export const labelClass = "flex flex-col gap-1.5 text-sm font-bold text-ink";
export const hintClass = "text-xs font-medium text-cool-sky-300";
