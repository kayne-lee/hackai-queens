import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Opportunities } from "~/components/creator/opportunities";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { creatorCity } from "~/server/discovery";

export const metadata: Metadata = { title: "Creator dashboard" };

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Creator home. The page's job is "who should I pitch next?": the three ways
 * to land a brand (warm intros, local brands we found, brands on the
 * platform) lead as tabs; profile/portfolio/mutual tools sit in a quiet side
 * column, and setup nudges appear only while something is missing.
 */
export default async function CreatorDashboard({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const { path } = await searchParams;
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    include: {
      _count: { select: { portfolioItems: true, connections: true, dynamicPortfolios: true } },
    },
  });
  if (!profile) redirect("/creator/onboarding");

  const located = await creatorCity(profile.id);
  const videos = profile._count.portfolioItems;
  const mutuals = profile._count.connections;
  const portfolios = profile._count.dynamicPortfolios;
  const name = profile.name ?? session.user.name ?? session.user.username;

  const setup = [
    videos === 0 && { label: "Import your TikTok videos", href: "/creator/onboarding" },
    !profile.city && {
      label: located ? `Confirm you're in ${located.city.name}` : "Add your city",
      href: "/creator/profile",
    },
    mutuals === 0 && { label: "Add mutuals for warm intros", href: "/creator/intros" },
  ].filter((step): step is { label: string; href: string } => Boolean(step));

  const where = located ? ` in ${located.city.name}` : "";
  const summary =
    videos === 0
      ? `Import your videos so we can match you with brands${where}.`
      : `You're set up${where} with ${plural(videos, "video")} and ${
          mutuals ? plural(mutuals, "mutual") : "no mutuals yet"
        }.`;

  const kit = [
    { label: "Profile, videos & brand plan", value: videos, href: "/creator/profile" },
    { label: "Pitch portfolios", value: portfolios, href: "/creator/portfolios" },
    { label: "Mutuals & warm intros", value: mutuals, href: "/creator/intros" },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black tracking-tight text-ink sm:text-5xl">Hi {name}</h1>
          <p className="mt-2 text-base text-cool-sky-200">{summary}</p>
        </div>
        <BrutalButton href="/creator/profile" variant="ghost" size="sm">
          Edit profile
        </BrutalButton>
      </header>

      {setup.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-chunky border-2 border-ink bg-royal-gold-500 px-4 py-3 shadow-brutal-sm">
          <span className="text-sm font-black text-ink">
            Finish setting up ({3 - setup.length} of 3 done)
          </span>
          {setup.map((step) => (
            <BrutalButton key={step.href + step.label} href={step.href} size="sm" variant="ghost">
              {step.label}
            </BrutalButton>
          ))}
        </div>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Opportunities initialPath={path} />

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <GlassCard brutal className="p-5">
            <h2 className="text-lg font-black text-ink">Your pitch kit</h2>
            <ul className="mt-3 flex flex-col">
              {kit.map((item) => (
                <li key={item.href} className="border-t-2 border-ink/10 first:border-t-0">
                  <Link
                    href={item.href}
                    className="flex items-center justify-between gap-3 rounded-lg px-1 py-3 text-sm font-bold text-ink hover:bg-cool-sky-900/40 focus-visible:outline-2 focus-visible:outline-rose-kiss-500"
                  >
                    <span>{item.label}</span>
                    <span className="min-w-8 rounded-md border-2 border-ink bg-bright-snow px-2 py-0.5 text-center text-xs font-black">
                      {item.value}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <BrutalButton href="/creator/portfolios" variant="primary" size="sm" className="mt-4 w-full">
              Build a pitch portfolio
            </BrutalButton>
          </GlassCard>
        </aside>
      </div>
    </main>
  );
}
