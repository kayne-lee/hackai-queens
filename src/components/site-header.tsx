import Link from "next/link";

import { auth } from "~/server/auth";
import { SignOutButton } from "~/components/sign-out-button";

export async function SiteHeader() {
  const session = await auth();

  return (
    <header className="sticky top-0 z-40 border-b border-white/50 bg-white/60 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-base font-semibold">
          <span className="inline-block h-6 w-6 rounded-full bg-linear-to-br from-cool-sky-400 to-rose-kiss-500" />
          <span>UGC Connections</span>
        </Link>

        <nav className="flex items-center gap-2 text-sm">
          {session?.user ? (
            <>
              <span className="hidden text-cool-sky-200 sm:inline">
                {session.user.name ?? session.user.username} ·{" "}
                {session.user.role === "BUSINESS" ? "Business" : "Creator"}
              </span>
              <Link
                href={
                  session.user.role === "BUSINESS" ? "/business" : "/creator"
                }
                className="rounded-full px-3 py-1.5 font-medium text-cool-sky-200 hover:bg-cool-sky-900"
              >
                Dashboard
              </Link>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="rounded-full px-3 py-1.5 text-cool-sky-200 hover:bg-cool-sky-900"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                className="rounded-full bg-cool-sky-500 px-4 py-1.5 font-medium text-white shadow-sm transition hover:bg-cool-sky-400"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
