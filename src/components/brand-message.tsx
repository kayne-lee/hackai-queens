import type { ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import { Card } from "~/components/ui/card";

/** Branded message panel for 404 / error states. */
export function BrandMessage({
  meta,
  title,
  children,
  actions,
}: {
  /** Optional small label next to the mark, such as a status code. */
  meta?: ReactNode;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-20">
      <Card className="p-8">
        <div className="flex items-center gap-3">
          <BrandMark className="h-10 w-10" />
          {meta}
        </div>
        <h1 className="text-ink mt-6 text-3xl font-black tracking-tight">
          {title}
        </h1>
        <p className="text-cool-sky-200 mt-3">{children}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">{actions}</div>
      </Card>
    </main>
  );
}
