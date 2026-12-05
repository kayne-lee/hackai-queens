"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  BrutalButton,
  type BrutalButtonSize,
  type BrutalButtonVariant,
} from "~/components/ui/brutal-button";

const COPIED_MS = 1800;

/** Clipboard write with a short-lived `copied` flag. Resolves true on success. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      return true;
    } catch {
      setCopied(false);
      return false;
    }
  }, []);

  return { copied, copy };
}

/** A button that copies `text`; its label reads "Copied" for a moment after. */
export function CopyButton({
  text,
  label,
  variant = "ghost",
  size = "sm",
  className,
}: {
  text: string;
  label: string;
  variant?: BrutalButtonVariant;
  size?: BrutalButtonSize;
  className?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <BrutalButton
      type="button"
      size={size}
      variant={variant}
      className={className}
      onClick={() => void copy(text)}
      aria-live="polite"
    >
      {copied ? "Copied" : label}
    </BrutalButton>
  );
}
