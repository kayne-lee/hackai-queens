import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "~/server/auth";
import { db } from "~/server/db";

export default async function CreatorDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    include: {
      _count: { select: { portfolioItems: true, connections: true } },
    },
  });

  const hasProfile = Boolean(profile?.handleIg || profile?.handleTiktok);
  const hasPortfolio = (profile?._count.portfolioItems ?? 0) > 0;

  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Creator dashboard
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Hi {session.user.name ?? session.user.username} 👋
      </h1>
      <p className="mt-2 text-cool-sky-200">
        Get in front of local brands — the warm way.
      </p>

      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        <article className="glass-surface flex flex-col rounded-3xl p-6">
          <h2 className="text-lg font-semibold text-cool-sky-100">
            Creator profile
          </h2>
          <p className="mt-1 text-sm text-cool-sky-200">
            {hasProfile && hasPortfolio
              ? `${profile?._count.portfolioItems} portfolio items · ${profile?._count.connections} connections`
              : "Add your handles, intro and past work."}
          </p>
          <Link
            href="/creator/onboarding"
            className="mt-4 inline-flex w-fit rounded-full bg-cool-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cool-sky-400"
          >
            {hasProfile && hasPortfolio ? "Edit profile" : "Build my profile"}
          </Link>
        </article>

        <article className="glass-surface flex flex-col rounded-3xl p-6">
          <h2 className="text-lg font-semibold text-cool-sky-100">
            Warm intros
          </h2>
          <p className="mt-1 text-sm text-cool-sky-200">
            Find mutuals who have worked with local brands and ask for an intro.
          </p>
          <Link
            href="/creator/intros"
            className="mt-4 inline-flex w-fit rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-semibold text-cool-sky-200 hover:bg-cool-sky-900"
          >
            View warm intros
          </Link>
        </article>

        <article className="glass-surface flex flex-col rounded-3xl p-6">
          <h2 className="text-lg font-semibold text-cool-sky-100">
            UGC portfolios
          </h2>
          <p className="mt-1 text-sm text-cool-sky-200">
            Build a targeted portfolio for a specific business.
          </p>
          <Link
            href="/creator/portfolios"
            className="mt-4 inline-flex w-fit rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-semibold text-cool-sky-200 hover:bg-cool-sky-900"
          >
            Build a portfolio
          </Link>
        </article>

        <article className="glass-surface flex flex-col rounded-3xl p-6">
          <h2 className="text-lg font-semibold text-cool-sky-100">
            Connections
          </h2>
          <p className="mt-1 text-sm text-cool-sky-200">
            Import your mutuals so we can find warm paths to brands.
          </p>
          <Link
            href="/creator/intros"
            className="mt-4 inline-flex w-fit rounded-full border border-cool-sky-800 px-4 py-2 text-sm font-semibold text-cool-sky-200 hover:bg-cool-sky-900"
          >
            Manage connections
          </Link>
        </article>
      </section>
    </main>
  );
}
