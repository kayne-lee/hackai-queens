"use client";

import { usePathname } from "next/navigation";

/**
 * The public portfolio (`/p/<slug>`) is a standalone page, so the app chrome
 * (the "Creator Circle" header + nav) is hidden there to keep it clean.
 * Elsewhere it marks wide routes so the header matches the page width.
 */
export function SiteHeaderGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/p/")) return null;
  // The portfolio builder and editor run wider than other pages, so the
  // header widens with them and the two keep the same edges.
  const wide = /^\/creator\/portfolios\/[^/]+/.test(pathname ?? "");
  return (
    <div className="group/chrome" data-wide={wide ? "" : undefined}>
      {children}
    </div>
  );
}
