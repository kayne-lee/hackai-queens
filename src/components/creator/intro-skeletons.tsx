import type { CSSProperties } from "react";

import { cn } from "~/lib/utils";

/**
 * Loading states for the warm-intro pages, built from the brand's card
 * loader (`cc-skeleton`) but laid out like the real cards (same padding,
 * line heights, video tile and message box) so nothing jumps when the data
 * arrives and everything appears at once.
 */

/** One pale bar centred in a line box of the real text's height. */
function Line({
  h,
  w,
  bar = 14,
  className,
}: {
  /** Tailwind height class of the real line (e.g. "h-7" for text-lg). */
  h: string;
  w: CSSProperties["width"];
  bar?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center", h, className)}>
      <i style={{ width: w, height: bar }} />
    </div>
  );
}

function Shell({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="cc-skeleton cc-skeleton--fill cc-skeleton--free" aria-hidden="true">
      <div className={className}>{children}</div>
    </div>
  );
}

/** A box-shaped placeholder (button, field, badge, video). */
function Block({ className, style }: { className?: string; style?: CSSProperties }) {
  return <i className={cn("cc-sk-block rounded-lg", className)} style={style} />;
}

/** Matches `FollowerSync` once followers are imported. */
export function FollowerSyncSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <Shell className={compact ? "p-5" : "p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="w-full max-w-prose">
          <Line h="h-7" w="45%" bar={18} />
          <Line h="h-5" w="95%" className="mt-1" />
          <Line h="h-5" w="90%" className="sm:hidden" />
          <Line h="h-5" w="60%" className="sm:hidden" />
        </div>
        <Block className="h-7 w-36" />
      </div>
      <Block className="mt-4 h-11 w-44 sm:h-9" />
    </Shell>
  );
}

/** Matches the "Your Mutuals" card on /creator/intros. */
export function MutualsSkeleton() {
  return (
    <Shell className="p-6">
      <Line h="h-7" w="30%" bar={18} />
      <Line h="h-5" w="90%" className="mt-1" />
      <Line h="h-5" w="85%" className="md:hidden" />
      <Line h="h-5" w="50%" className="sm:hidden" />
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Block className="h-11 w-full" />
        <Block className="h-11 w-full shrink-0 sm:w-32" />
      </div>
      <Line h="h-5" w={120} className="mt-4" />
    </Shell>
  );
}

/** Matches `WarmIntroCard`: brand, reason, known-for tags, video tile + message. */
export function WarmIntroCardSkeleton() {
  return (
    <Shell className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-2">
        <Line h="h-7" w="35%" bar={20} />
        <Line h="h-5" w="55%" className="-mt-1" />
        {/* Phones: the reason wraps to two lines and the tags to two rows. */}
        <Line h="h-5" w="35%" className="sm:hidden" />
        <div className="flex flex-wrap items-center gap-1.5">
          <Line h="h-[22px]" w={64} bar={12} />
          <Block className="h-[22px] w-24" />
          <Block className="h-[22px] w-28" />
          <Block className="h-[22px] w-24" />
        </div>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
        <div className="w-28 shrink-0 sm:w-32">
          <div className="rounded-chunky border-ink flex flex-col gap-2 border-2 p-2">
            <Block className="aspect-[9/16] h-auto w-full rounded-lg" />
            <div className="flex flex-col">
              <Line h="h-4" w="80%" bar={10} />
              <Line h="h-4" w="65%" bar={10} />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Phones: the message box grows to its text (about 290px). */}
          <Block className="rounded-chunky h-72 w-full sm:h-auto sm:min-h-40 sm:flex-1" />
          <div className="flex items-center justify-between gap-4">
            <Block className="h-11 w-52 sm:h-9" />
            <Line h="h-5" w={60} />
          </div>
        </div>
      </div>
    </Shell>
  );
}

/** The intros section heading + subtitle, spaced like the real section. */
export function IntroSectionSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="cc-skeleton cc-skeleton--fill cc-skeleton--free cc-skeleton--plain">
        <Line h="h-7" w="40%" bar={18} />
        <Line h="h-5" w="70%" className="mt-5" />
        <Line h="h-5" w="40%" className="sm:hidden" />
      </div>
      <div className="mt-4">
        <WarmIntroListSkeleton count={count} />
      </div>
    </div>
  );
}

/** A labelled stack of intro card skeletons. */
export function WarmIntroListSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading your intros" className="flex flex-col gap-4">
      {Array.from({ length: count }, (_, i) => (
        <WarmIntroCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * The whole /creator/intros body while loading. Used by the route's
 * loading.tsx and by IntrosClient while its queries load, so the page shows
 * one continuous loader instead of a page loader followed by skeletons.
 */
export function IntrosPageSkeleton() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-label="Loading your intros">
      <FollowerSyncSkeleton />
      <MutualsSkeleton />
      <IntroSectionSkeleton />
    </div>
  );
}

/**
 * The dashboard's warm-intros feed while loading (follower card + intro
 * cards, stacked like the loaded feed). Also shown before the dashboard has
 * picked a tab, so there's one continuous loader.
 */
export function WarmIntrosFeedSkeleton({
  label = "Checking your mutuals",
}: { label?: string } = {}) {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label={label}>
      <FollowerSyncSkeleton compact />
      <WarmIntroListSkeleton />
    </div>
  );
}
