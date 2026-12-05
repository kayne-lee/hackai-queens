import { redirect } from "next/navigation";

import { LocalBrands } from "~/components/creator/local-brands";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { SectionHeading } from "~/components/ui/section-heading";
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

  const hasProfile = Boolean(profile?.handleTiktok);
  const hasPortfolio = (profile?._count.portfolioItems ?? 0) > 0;

  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <SectionHeading
        eyebrow="Creator dashboard"
        title={<>Hi {session.user.name ?? session.user.username} 👋</>}
        subtitle="Get in front of local brands — the warm way."
      />

      <section className="mt-8 grid gap-5 sm:grid-cols-2">
        <GlassCard brutal className="flex flex-col p-6">
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 rounded border-2 border-ink bg-cool-sky-500 shadow-brutal-sm" />
            <h2 className="text-lg font-black text-ink">Creator profile</h2>
          </div>
          <p className="mt-2 flex-1 text-sm text-cool-sky-200">
            {hasProfile && hasPortfolio
              ? `${profile?._count.portfolioItems} portfolio items · ${profile?._count.connections} connections`
              : "Add your handles, intro and past work."}
          </p>
          <BrutalButton
            href={
              hasProfile || hasPortfolio ? "/creator/profile" : "/creator/onboarding"
            }
            variant="primary"
            size="sm"
            className="mt-4 w-fit"
          >
            {hasProfile && hasPortfolio ? "Edit profile" : "Build my profile"}
          </BrutalButton>
        </GlassCard>

        <GlassCard brutal className="flex flex-col p-6">
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 rounded border-2 border-ink bg-rose-kiss-500 shadow-brutal-sm" />
            <h2 className="text-lg font-black text-ink">Warm intros</h2>
          </div>
          <p className="mt-2 flex-1 text-sm text-cool-sky-200">
            Find mutuals who have worked with local brands and ask for an intro.
          </p>
          <BrutalButton
            href="/creator/intros"
            variant="ghost"
            size="sm"
            className="mt-4 w-fit"
          >
            View warm intros
          </BrutalButton>
        </GlassCard>

        <GlassCard brutal className="flex flex-col p-6">
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 rounded border-2 border-ink bg-royal-gold-500 shadow-brutal-sm" />
            <h2 className="text-lg font-black text-ink">UGC portfolios</h2>
          </div>
          <p className="mt-2 flex-1 text-sm text-cool-sky-200">
            Build a targeted portfolio for a specific business.
          </p>
          <BrutalButton
            href="/creator/portfolios"
            variant="ghost"
            size="sm"
            className="mt-4 w-fit"
          >
            Build a portfolio
          </BrutalButton>
        </GlassCard>

        <GlassCard brutal className="flex flex-col p-6">
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 rounded border-2 border-ink bg-sky-blue-500 shadow-brutal-sm" />
            <h2 className="text-lg font-black text-ink">Connections</h2>
          </div>
          <p className="mt-2 flex-1 text-sm text-cool-sky-200">
            Import your mutuals so we can find warm paths to brands.
          </p>
          <BrutalButton
            href="/creator/intros"
            variant="ghost"
            size="sm"
            className="mt-4 w-fit"
          >
            Manage connections
          </BrutalButton>
        </GlassCard>
      </section>

      <div className="mt-12">
        <LocalBrands />
      </div>
    </main>
  );
}
