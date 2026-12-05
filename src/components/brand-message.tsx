import type { ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import { GlassCard } from "~/components/ui/glass-card";

/** Centered branded card for 404 / error states. */
export function BrandMessage({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <BrandMark className="h-16 w-16 -rotate-6" />
      <GlassCard brutal rootClassName="mt-8 w-full" className="p-8">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-rose-kiss-300">
          {eyebrow}
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-ink">
          {title}
        </h1>
        <p className="mt-3 text-cool-sky-200">{children}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {actions}
        </div>
      </GlassCard>
    </main>
  );
}
