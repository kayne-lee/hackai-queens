import Link from "next/link";

import { BRAND, BrandLockup, BrandMark } from "~/components/brand";
import { SignOutButton } from "~/components/sign-out-button";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { auth } from "~/server/auth";

export async function SiteHeader() {
  const session = await auth();

  return (
    <header className="sticky top-0 z-40 mx-auto max-w-6xl px-4 pt-3 group-data-wide/chrome:max-w-[1400px]">
      <Card className="px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            aria-label={`${BRAND.name} home`}
            className="focus-visible:outline-ink flex min-h-11 items-center rounded-md focus-visible:outline-3 focus-visible:outline-offset-2"
          >
            {/* Exact kit lockup from sm up; mark only on narrow screens. */}
            <BrandMark className="h-8 w-8 sm:hidden" />
            <BrandLockup className="hidden h-8 sm:block" />
          </Link>

          <nav className="flex items-center gap-2 text-sm">
            {session?.user ? (
              <>
                <span className="text-cool-sky-200 hidden sm:inline">
                  {session.user.name ?? session.user.username}
                </span>
                <BrutalButton href="/creator" variant="ghost" size="sm">
                  Dashboard
                </BrutalButton>
                <SignOutButton />
              </>
            ) : (
              <>
                <BrutalButton href="/sign-in" variant="ghost" size="sm">
                  Sign In
                </BrutalButton>
                <BrutalButton href="/sign-up" variant="primary" size="sm">
                  Create Account
                </BrutalButton>
              </>
            )}
          </nav>
        </div>
      </Card>
    </header>
  );
}
