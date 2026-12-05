import Link from "next/link";

import type { CSSProperties } from "react";

import { BrandHero } from "~/components/brand-hero";
import { CircleFlow } from "~/components/landing/circle-flow";
import { CoachDemo } from "~/components/landing/coach-demo";
import { HeroStage } from "~/components/landing/hero-stage";
import { LocalScan, type LocalScanStats } from "~/components/landing/local-scan";
import { LandingMotion } from "~/components/landing/motion";
import { PinnedSteps } from "~/components/landing/pinned-steps";
import { PortfolioDeck } from "~/components/landing/portfolio-deck";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { SAMPLE_PORTFOLIO_SLUG } from "~/lib/sample";
import { db } from "~/server/db";
import { DISCOVERY_CITIES } from "~/server/discovery/cities";

const sectionTitle =
  "text-ink max-w-2xl text-3xl leading-[1.05] font-black tracking-tight sm:text-5xl";
const sectionLede =
  "text-cool-sky-200 mt-4 max-w-xl text-lg leading-relaxed";

const faqs = [
  {
    q: "Do you message my contacts?",
    a: "No. We find the mutuals who can introduce you and draft the message. You copy it and send it yourself, whenever you want.",
  },
  {
    q: "Is it free?",
    a: "Yes, Creator Circle is free for creators for now.",
  },
  {
    q: "What does “local” mean?",
    a: "Independent cafés, dessert spots and restaurants in your city. We map them from public data, leave out chains, and show you the ones creators have already posted about.",
  },
  {
    q: "How do you know a brand works with creators?",
    a: "We check each spot’s Instagram collab posts and the TikToks that mention it, keep the ones made by real creators (not venues or tourism accounts), and weigh paid partnerships and #ad or #gifted posts more.",
  },
  {
    q: "What if none of my mutuals know a brand?",
    a: "That’s what local brands are for. Pick a spot that already works with creators and we find their email or phone and draft a pitch for you to send.",
  },
  {
    q: "Which platforms do you support?",
    a: "You connect with TikTok. To find brands that work with creators, we also check local businesses’ Instagram and TikTok posts.",
  },
  {
    q: "What if you can’t read my profile?",
    a: "Social profiles can’t always be read automatically. When that happens you can add your details and videos by hand and keep going.",
  },
];

/** Live discovery counts for the local brands section (null if unseeded). */
async function localScanStats(): Promise<LocalScanStats | null> {
  try {
    const [mapped, ready] = await Promise.all([
      db.localBusiness.count(),
      db.localBusiness.count({
        where: { ugcStatus: { in: ["CONFIRMED", "LIKELY"] } },
      }),
    ]);
    return { mapped, ready, cities: DISCOVERY_CITIES.map((city) => city.name) };
  } catch {
    return null;
  }
}

/** Hero blocks, from the brand intro (rose, sky, gold, sky circle). */
const HERO_BLOCKS = [
  {
    pos: "left-2 top-6 h-24 w-24",
    depth: 1.6,
    rotate: "-10deg",
    float: "5s",
    tone: "rounded-[1.25rem] bg-rose-kiss-500 shadow-brutal",
  },
  {
    pos: "right-4 top-36 h-16 w-16",
    depth: 2.2,
    rotate: "12deg",
    float: "6s",
    tone: "rounded-chunky bg-cool-sky-500 shadow-brutal",
  },
  {
    pos: "right-[6%] top-[26rem] h-12 w-12",
    depth: 2.8,
    rotate: "-6deg",
    float: "4.2s",
    tone: "rounded-chunky bg-royal-gold-500 shadow-brutal-sm",
  },
  {
    pos: "left-[38%] top-[37rem] h-10 w-10",
    depth: 2.4,
    rotate: "0deg",
    float: "5.5s",
    tone: "rounded-full bg-sky-blue-500 shadow-brutal-sm",
  },
];

export default async function Home() {
  // Only link the sample if the seeded demo portfolio exists in this DB.
  const sample = await db.dynamicPortfolio
    .findUnique({
      where: { slug: SAMPLE_PORTFOLIO_SLUG },
      select: { slug: true, published: true },
    })
    .catch(() => null);
  const sampleHref = sample?.published ? `/p/${sample.slug}` : null;
  const localStats = await localScanStats();

  return (
    <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-16 sm:py-24">
      <LandingMotion />

      <section data-progress="scroll" className="relative isolate">
        {/* The brand intro's four blocks (public/brand/intro.html): they pop
            in, bob gently, and drift at their own depth as you scroll. */}
        {HERO_BLOCKS.map((b, i) => (
          <div
            key={i}
            aria-hidden
            className={`cc-parallax pointer-events-none absolute -z-10 hidden lg:block ${b.pos}`}
            style={{ "--depth": b.depth } as CSSProperties}
          >
            <div
              className="cc-blob h-full w-full"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <div
                className={`cc-blob-float border-ink h-full w-full border-[3px] ${b.tone}`}
                style={
                  {
                    "--r": b.rotate,
                    animationDuration: b.float,
                  } as CSSProperties
                }
              />
            </div>
          </div>
        ))}

        <BrandHero />

        <div className="relative mx-auto max-w-3xl text-center">
          <p
            className="cc-rise text-cool-sky-200 mx-auto mt-6 max-w-2xl text-lg leading-relaxed"
            style={{ animationDelay: "200ms" }}
          >
            Get a warm intro from a mutual who already made videos for a local
            brand, or find the cafés and restaurants near you that already work
            with creators. Then send each one a portfolio built for it.
          </p>

          <div
            className="cc-nudge mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            style={{ animationDelay: "240ms" }}
          >
            <BrutalButton
              href="/sign-up"
              size="lg"
              variant="primary"
              className="w-full sm:w-auto"
            >
              Join as a Creator
            </BrutalButton>
          </div>

          {sampleHref ? (
            <p
              className="cc-nudge text-cool-sky-200 mt-5 text-sm font-bold"
              style={{ animationDelay: "280ms" }}
            >
              <Link
                href={sampleHref}
                className="decoration-rose-kiss-500 hover:text-ink focus-visible:outline-ink inline-block py-3 underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2"
              >
                See a Sample Portfolio →
              </Link>
            </p>
          ) : null}
        </div>

        <HeroStage />
      </section>

      <section aria-labelledby="flow-heading" className="mt-24">
        <h2 id="flow-heading" className={sectionTitle}>
          Warm Intros Through Your Mutuals
        </h2>
        <p className={sectionLede}>
          We check which of your mutuals have posted for local brands, then
          draft an intro you can send them.
        </p>
        <CircleFlow />
      </section>

      <LocalScan stats={localStats} />

      <PinnedSteps />

      <section aria-labelledby="fan-heading" className="mt-24 md:mt-8">
        <h2 id="fan-heading" className={sectionTitle}>
          One Portfolio per Brand
        </h2>
        <p className={sectionLede}>
          Each brand gets its own link, with your most relevant videos first.
        </p>
        <PortfolioDeck />
        {sampleHref ? (
          <div className="mt-10">
            <BrutalButton href={sampleHref} variant="ghost">
              See a Sample Portfolio
            </BrutalButton>
          </div>
        ) : null}
      </section>

      <CoachDemo />

      <section
        aria-labelledby="faq-heading"
        className="mx-auto mt-28 max-w-2xl"
      >
        <h2
          id="faq-heading"
          className="text-ink text-center text-4xl font-black tracking-tight sm:text-5xl"
        >
          Frequently Asked Questions
        </h2>
        <div className="border-ink mt-10 border-t-2">
          {faqs.map((faq) => (
            <details key={faq.q} className="group border-ink border-b-2">
              <summary className="text-ink focus-visible:outline-ink flex min-h-11 cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-bold focus-visible:outline-3 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
                {faq.q}
                <svg
                  aria-hidden
                  viewBox="0 0 16 16"
                  className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-45"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="square"
                >
                  <path d="M8 1v14M1 8h14" />
                </svg>
              </summary>
              <p className="text-cool-sky-200 pr-10 pb-6 leading-relaxed">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <Card className="mt-16 flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-ink text-2xl font-black tracking-tight">
            Start with Your TikTok Handle
          </h2>
          <p className="text-cool-sky-200 mt-1 max-w-xl">
            We import your 10 latest videos and show which mutuals already work
            with local brands.
          </p>
        </div>
        <BrutalButton href="/sign-up" variant="primary" size="lg">
          Import My TikTok
        </BrutalButton>
      </Card>
    </main>
  );
}
