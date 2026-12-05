import Link from "next/link";

import { BRAND, BrandMark } from "~/components/brand";
import { SignOutButton } from "~/components/sign-out-button";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { auth } from "~/server/auth";

export async function SiteHeader() {
  const session = await auth();

  return (
    <header className="sticky top-0 z-40 px-3 pt-3">
      <GlassCard
        brutal
        radius={16}
        tintOpacity={0.35}
        rootClassName="mx-auto max-w-6xl"
        className="px-4 py-3"
      >
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            aria-label={`${BRAND.name} home`}
            className="group flex items-center gap-2.5 text-lg font-black tracking-tight text-ink"
          >
            <BrandMark className="h-9 w-9 transition-transform duration-200 group-hover:-rotate-12" />
            <span className="hidden tracking-[-0.035em] sm:inline">
              {BRAND.name}
            </span>
          </Link>

          <nav className="flex items-center gap-2 text-sm">
            {session?.user ? (
              <>
                <span className="hidden text-cool-sky-200 sm:inline">
                  {session.user.name ?? session.user.username} ·{" "}
                  {session.user.role === "BUSINESS" ? "Business" : "Creator"}
                </span>
                <BrutalButton
                  href={
                    session.user.role === "BUSINESS" ? "/business" : "/creator"
                  }
                  variant="ghost"
                  size="sm"
                >
                  Dashboard
                </BrutalButton>
                <SignOutButton />
              </>
            ) : (
              <>
                <BrutalButton href="/sign-in" variant="ghost" size="sm">
                  Sign in
                </BrutalButton>
                <BrutalButton href="/sign-up" variant="primary" size="sm">
                  Get started
                </BrutalButton>
              </>
            )}
          </nav>
        </div>
      </GlassCard>
    </header>
  );
}
