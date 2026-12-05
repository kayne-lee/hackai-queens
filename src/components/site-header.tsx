import Link from "next/link";

import { BRAND, BrandLockup, BrandMark } from "~/components/brand";
import { SignOutButton } from "~/components/sign-out-button";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { auth } from "~/server/auth";
import { db } from "~/server/db";

export async function SiteHeader() {
  const session = await auth();
  // The creator's own name (e.g. "Naveini"), not the account name ("nav").
  const profile = session?.user
    ? await db.creatorProfile
        .findUnique({ where: { userId: session.user.id }, select: { name: true } })
        .catch(() => null)
    : null;
  const fullName =
    profile?.name?.trim() || session?.user.name?.trim() || session?.user.username || "";
  const firstName = fullName.split(/\s+/)[0] ?? "";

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
                {/* Who's signed in, as a chip in the same style as the buttons. */}
                <BrutalButton
                  href="/creator/profile"
                  variant="ghost"
                  size="sm"
                  aria-label={`Your profile (${fullName})`}
                  className="hidden py-1 pl-1.5 sm:inline-flex"
                >
                  <span
                    aria-hidden="true"
                    className="border-ink bg-royal-gold-500 grid h-6 w-6 place-items-center rounded-full border-2 text-[11px] font-black uppercase"
                  >
                    {firstName.slice(0, 1)}
                  </span>
                  <span className="max-w-32 truncate">{firstName}</span>
                </BrutalButton>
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
