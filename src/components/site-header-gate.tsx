"use client";

import { usePathname } from "next/navigation";

/**
 * The public portfolio (`/p/<slug>`) is a standalone page, so the app chrome
 * (the "Creator Circle" header + nav) is hidden there to keep it clean.
 */
export function SiteHeaderGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/p/")) return null;
  return <>{children}</>;
}
