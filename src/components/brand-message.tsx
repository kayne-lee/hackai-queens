import type { ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import { Card } from "~/components/ui/card";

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
      <Card className="mt-8 w-full p-8">
        <p className="text-rose-kiss-300 text-xs font-black tracking-[0.2em] uppercase">
          {eyebrow}
        </p>
        <h1 className="text-ink mt-2 text-3xl font-black tracking-tight">
          {title}
        </h1>
        <p className="text-cool-sky-200 mt-3">{children}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {actions}
        </div>
      </Card>
    </main>
  );
}
