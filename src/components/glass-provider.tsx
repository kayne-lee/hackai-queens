"use client";

import { GlassScope } from "~/components/liquikit/glass/scope";
import { GlassThemeProvider } from "~/components/liquikit/glass/theme";

export function GlassProvider({ children }: { children: React.ReactNode }) {
  return (
    <GlassThemeProvider theme="light">
      <GlassScope refraction="content" className="min-h-screen">
        {children}
      </GlassScope>
    </GlassThemeProvider>
  );
}
