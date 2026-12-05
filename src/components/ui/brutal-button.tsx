"use client";

import Link from "next/link";
import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";

import { BusyDots } from "~/components/ui/loaders";
import { cn } from "~/lib/utils";

export type BrutalButtonVariant = "primary" | "accent" | "danger" | "ghost";
export type BrutalButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-chunky border-2 border-ink font-bold tracking-tight transition-[transform,box-shadow,background-color,color] duration-100 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none aria-busy:translate-x-[2px]! aria-busy:translate-y-[2px]! aria-busy:opacity-100!";

const VARIANTS: Record<BrutalButtonVariant, string> = {
  primary: "bg-cool-sky-500 text-ink shadow-brutal hover:bg-cool-sky-400",
  accent: "bg-royal-gold-500 text-ink shadow-brutal hover:bg-royal-gold-400",
  danger: "bg-rose-kiss-500 text-ink shadow-brutal hover:bg-rose-kiss-400",
  ghost: "bg-bright-snow text-ink shadow-brutal hover:bg-cool-sky-900",
};

const SIZES: Record<BrutalButtonSize, string> = {
  sm: "min-h-11 px-3 py-1.5 text-xs sm:min-h-9",
  md: "min-h-11 px-4 py-2 text-sm",
  lg: "px-6 py-3 text-base",
};

type SharedProps = {
  variant?: BrutalButtonVariant;
  size?: BrutalButtonSize;
  fullWidth?: boolean;
  /** Work in progress: disables the button and shows hopping busy dots. */
  busy?: boolean;
  className?: string;
  children: ReactNode;
};

type BrutalButtonAsButton = SharedProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
    href?: undefined;
  };

type BrutalButtonAsLink = SharedProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "children"> & {
    href: string;
  };

export type BrutalButtonProps = BrutalButtonAsButton | BrutalButtonAsLink;

/**
 * A real `<button>` or (when `href` is set) a Next `<Link>`, with a thick ink
 * border, hard offset shadow, and a press-in effect. Neobrutalist accent — not
 * the primary skeleton, but the loud interactive layer.
 */
export function BrutalButton(props: BrutalButtonProps) {
  const {
    variant = "primary",
    size = "md",
    fullWidth = false,
    busy = false,
    className,
    children,
  } = props;

  const content = busy ? (
    <>
      {children}
      <BusyDots />
    </>
  ) : (
    children
  );

  const classes = cn(
    BASE,
    VARIANTS[variant],
    SIZES[size],
    fullWidth && "w-full",
    busy && "pointer-events-none",
    className,
  );

  if (props.href !== undefined) {
    const {
      href,
      variant: _variant,
      size: _size,
      fullWidth: _fullWidth,
      busy: _busy,
      className: _className,
      children: _children,
      ...rest
    } = props as BrutalButtonAsLink;

    return (
      <Link
        href={href}
        className={classes}
        aria-busy={busy || undefined}
        {...rest}
      >
        {content}
      </Link>
    );
  }

  const {
    variant: _variant,
    size: _size,
    fullWidth: _fullWidth,
    busy: _busy,
    className: _className,
    children: _children,
    disabled,
    ...rest
  } = props as BrutalButtonAsButton;

  return (
    <button
      className={classes}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {content}
    </button>
  );
}
