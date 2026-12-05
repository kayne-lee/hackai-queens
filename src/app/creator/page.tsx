import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Opportunities } from "~/components/creator/opportunities";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { creatorCity } from "~/server/discovery";

export const metadata: Metadata = { title: "Creator dashboard" };

function plural(count: number, word: string): string {
  return `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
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

  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    include: {
      _count: {
        select: {
          portfolioItems: true,
          connections: true,
          dynamicPortfolios: true,
        },
      },
    },
  });
  if (!profile) redirect("/creator/onboarding");

  const located = await creatorCity(profile.id);
  const videos = profile._count.portfolioItems;
  // Mutuals plus imported TikTok followers, so don't call them all "mutuals".
  const connections = profile._count.connections;
  const portfolios = profile._count.dynamicPortfolios;
  const name = profile.name ?? session.user.name ?? session.user.username;

  const setup = [
    videos === 0 && {
      label: "Import Your TikTok Videos",
      href: "/creator/onboarding",
    },
    !profile.city && {
      label: located
        ? `Confirm You're in ${located.city.name}`
        : "Add Your City",
      href: "/creator/profile",
    },
    connections === 0 && {
      label: "Add Mutuals for Warm Intros",
      href: "/creator/intros",
    },
  ].filter((step): step is { label: string; href: string } => Boolean(step));

  const where = located ? ` in ${located.city.name}` : "";
  const summary =
    videos === 0
      ? `Import your videos so we can match you with brands${where}.`
      : `You're set up${where} with ${plural(videos, "video")} and ${
          connections ? plural(connections, "connection") : "no connections yet"
        }.`;

  const kit = [
    {
      label: "Profile, videos & brand plan",
      value: videos,
      href: "/creator/profile",
    },
    {
      label: "Pitch portfolios",
      value: portfolios,
      href: "/creator/portfolios",
    },
    {
      label: "Followers, mutuals & warm intros",
      value: connections,
      href: "/creator/intros",
    },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-ink text-4xl font-black tracking-tight sm:text-5xl">
            Hi, {name.split(" ")[0]}
          </h1>
          <p className="text-cool-sky-200 mt-2 text-base">{summary}</p>
        </div>
        <BrutalButton href="/creator/profile" variant="ghost" size="sm">
          Edit Profile
        </BrutalButton>
      </header>

      {setup.length > 0 && (
        <div className="rounded-chunky border-ink bg-royal-gold-500 shadow-brutal-sm mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-2 px-4 py-3">
          <span className="text-ink text-sm font-black">
            Finish setup: {3 - setup.length} of 3 done
          </span>
          {setup.map((step) => (
            <Link
              key={step.href + step.label}
              href={step.href}
              className="text-ink focus-visible:outline-ink py-1 text-sm font-bold underline decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-3 focus-visible:outline-offset-2"
            >
              {step.label}
            </Link>
          ))}
        </div>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Opportunities initialPath={path} />

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5">
            <h2 className="text-ink text-lg font-black">Profile & portfolios</h2>
            <ul className="mt-3 flex flex-col">
              {kit.map((item) => (
                <li
                  key={item.href}
                  className="border-ink/10 border-t-2 first:border-t-0"
                >
                  <Link
                    href={item.href}
                    className="group text-ink focus-visible:outline-ink flex min-h-11 items-center justify-between gap-3 py-3 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2"
                  >
                    <span className="underline-offset-4 group-hover:underline">
                      {item.label}
                    </span>
                    <span className="border-ink bg-bright-snow min-w-8 rounded-md border-2 px-2 py-0.5 text-center text-xs font-black">
                      {item.value}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <BrutalButton
              href="/creator/portfolios"
              variant="ghost"
              size="sm"
              className="mt-4 w-full"
            >
              Build a Pitch Portfolio
            </BrutalButton>
          </Card>
        </aside>
      </div>
    </main>
  );
}
