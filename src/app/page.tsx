import Link from "next/link";

import type { CSSProperties } from "react";

import { BrandHero } from "~/components/brand-hero";
import { CircleFlow } from "~/components/landing/circle-flow";
import { CoachDemo } from "~/components/landing/coach-demo";
import { HeroStage } from "~/components/landing/hero-stage";
import { LandingMotion } from "~/components/landing/motion";
import { PinnedSteps } from "~/components/landing/pinned-steps";
import { PortfolioDeck } from "~/components/landing/portfolio-deck";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";
import { SAMPLE_PORTFOLIO_SLUG } from "~/lib/sample";
import { db } from "~/server/db";

type Audience = {
  id: string;
  label: string;
  title: string;
  accent: string;
  cta: { label: string; href: string };
  points: { title: string; body: string }[];
};

const audiences: Audience[] = [
  {
    id: "creators",
    label: "For creators",
    title: "Your mutuals open doors.",
    accent: "bg-cool-sky-500",
    cta: { label: "Join as a creator", href: "/sign-up?role=creator" },
    points: [
      {
        title: "Warm intros through mutuals",
        body: "Stop cold pitching. See which of your mutuals already work with the brands you want, and ask them for an intro.",
      },
      {
        title: "Brands that already hire creators",
        body: "Find local businesses and the UGC creators they've worked with, so you pitch the brands that say yes.",
      },
      {
        title: "A portfolio for every pitch",
        body: "We tailor a portfolio to each brand, leading with your most relevant videos, at a link with your name on it.",
      },
    ],
  },
  {
    id: "brands",
    label: "For brands",
    title: "Drop a handle, meet your creators.",
    accent: "bg-rose-kiss-500",
    cta: { label: "I'm a business", href: "/sign-up?role=business" },
    points: [
      {
        title: "We read your profile",
        body: "Paste your Instagram or TikTok and your website. We sum up what you sell and the content you already post.",
      },
      {
        title: "Tell us what you need",
        body: "Answer a couple of quick questions and set a budget. No briefs, no agency.",
      },
      {
        title: "Local creators who fit",
        body: "Get a ranked list of creators near you whose niche matches your business, with the reason for each match.",
      },
    ],
  },
];

const delay = (ms: number) =>
  ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

const kicker =
  "text-center text-xs font-black uppercase tracking-[0.2em] text-rose-kiss-300";
const sectionTitle =
  "mt-2 text-center text-3xl font-black tracking-tight text-ink sm:text-5xl";
const sectionLede =
  "mx-auto mt-4 max-w-xl text-center text-lg leading-relaxed text-cool-sky-200";

const faqs = [
  {
    q: "Do you message my contacts?",
    a: "No. We find the mutuals who can introduce you and draft the message. You copy it and send it yourself, whenever you want.",
  },
  {
    q: "Is it free?",
    a: "Yes, Creator Circle is free for now, for creators and brands.",
  },
  {
    q: 'What does "local" mean?',
    a: "We match on city and distance. Creators and brands in the same city rank higher, and closer ranks higher still.",
  },
  {
    q: "Which platforms do you support?",
    a: "Creators connect with TikTok. Brands can add Instagram, TikTok and their website so we get the full picture of what they sell.",
  },
  {
    q: "What if you can't read my profile?",
    a: "Social profiles can't always be read automatically. When that happens you can add your details and videos by hand and keep going.",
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

  return (
    <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-16 sm:py-24">
      <LandingMotion />

      <section data-progress="scroll" className="relative isolate">
        {/* Crisp brutalist accents — also give the glass something to refract. */}
        {[
          {
            pos: "-left-2 top-8 h-20 w-20",
            depth: 1.6,
            tone: "rotate-12 bg-rose-kiss-500 shadow-brutal",
          },
          {
            pos: "right-0 top-32 h-14 w-14",
            depth: 2.2,
            tone: "-rotate-12 bg-cool-sky-500 shadow-brutal",
          },
          {
            pos: "left-16 top-[44rem] h-10 w-10",
            depth: 2.8,
            tone: "rotate-6 bg-royal-gold-500 shadow-brutal-sm",
          },
        ].map((b, i) => (
          <div
            key={i}
            aria-hidden
            className={`cc-parallax pointer-events-none absolute hidden lg:block ${b.pos}`}
            style={{ "--depth": b.depth } as CSSProperties}
          >
            <div
              className="cc-blob h-full w-full"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div
                className={`rounded-chunky border-ink h-full w-full border-2 ${b.tone}`}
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
            <strong className="text-ink font-bold">
              Warm intros to local brands, through people you already know.
            </strong>{" "}
            Brands drop a handle and get matched with local creators who fit.
          </p>

          <div
            className="cc-nudge mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            style={{ animationDelay: "240ms" }}
          >
            <BrutalButton
              href="/sign-up?role=creator"
              size="lg"
              variant="primary"
              className="w-full sm:w-auto"
            >
              Join as a creator
            </BrutalButton>
            <BrutalButton
              href="/sign-up?role=business"
              size="lg"
              variant="ghost"
              className="w-full sm:w-auto"
            >
              I&apos;m a business
            </BrutalButton>
          </div>

          {sampleHref ? (
            <p
              className="cc-nudge text-cool-sky-200 mt-5 text-sm font-bold"
              style={{ animationDelay: "280ms" }}
            >
              <Link
                href={sampleHref}
                className="decoration-rose-kiss-500 hover:text-ink underline decoration-2 underline-offset-4"
              >
                See a sample portfolio →
              </Link>
            </p>
          ) : null}
        </div>

        <HeroStage />
      </section>

      <section aria-labelledby="flow-heading" className="mt-20">
        <div data-reveal>
          <p className={kicker}>Warm intros</p>
          <h2 id="flow-heading" className={sectionTitle}>
            Turn who you know into
            <br className="hidden sm:block" /> who you work with.
          </h2>
          <p className={sectionLede}>
            Your mutuals already work with local brands. We find them and line
            up the intro, so you never pitch cold.
          </p>
        </div>
        <CircleFlow />
        <div className="mt-12 flex justify-center" data-reveal>
          <BrutalButton href="/sign-up?role=creator" size="lg" variant="accent">
            Find my warm intros
          </BrutalButton>
        </div>
      </section>

      <section
        aria-label="Who it's for"
        className="mt-28 grid gap-6 md:grid-cols-2"
      >
        {audiences.map((audience, ai) => (
          <div
            key={audience.id}
            data-reveal={ai === 0 ? "stamp" : "stamp-r"}
            style={delay(ai * 140)}
            className="flex"
          >
            <GlassCard brutal className="flex flex-1 flex-col p-6 sm:p-8">
              <span
                className={`border-ink text-ink shadow-brutal-sm self-start rounded-lg border-2 px-2.5 py-1 text-xs font-black tracking-wide uppercase ${audience.accent}`}
              >
                {audience.label}
              </span>
              <h2 className="text-ink mt-4 text-2xl font-black tracking-tight">
                {audience.title}
              </h2>
              <ol className="mt-6 flex flex-1 flex-col gap-5">
                {audience.points.map((point, i) => (
                  <li key={point.title} className="flex gap-4">
                    <span
                      aria-hidden
                      style={{
                        transitionDelay: `calc(var(--reveal-delay, 0ms) + ${250 + i * 90}ms)`,
                      }}
                      className={`cc-pop rounded-chunky border-ink text-ink shadow-brutal-sm inline-flex h-9 w-9 shrink-0 items-center justify-center border-2 text-sm font-black ${audience.accent}`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 className="text-ink leading-tight font-black">
                        {point.title}
                      </h3>
                      <p className="text-cool-sky-200 mt-1 text-sm leading-relaxed">
                        {point.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <BrutalButton
                href={audience.cta.href}
                variant={audience.id === "creators" ? "primary" : "ghost"}
                className="mt-8 self-start"
              >
                {audience.cta.label}
              </BrutalButton>
            </GlassCard>
          </div>
        ))}
      </section>

      <PinnedSteps />

      <section aria-labelledby="fan-heading" className="mt-24 md:mt-8">
        <div data-reveal>
          <p className={kicker}>Portfolios</p>
          <h2 id="fan-heading" className={sectionTitle}>
            A portfolio for every pitch.
          </h2>
          <p className={sectionLede}>
            One set of videos, re-ordered for each brand. Every version lives at
            a link with your name on it.
          </p>
        </div>
        <PortfolioDeck />
        <div
          className="relative mt-10 flex flex-col items-center gap-3"
          data-reveal
        >
          {sampleHref ? (
            <BrutalButton href={sampleHref} size="lg" variant="primary">
              See a sample portfolio
            </BrutalButton>
          ) : (
            <BrutalButton
              href="/sign-up?role=creator"
              size="lg"
              variant="primary"
            >
              Build my portfolio
            </BrutalButton>
          )}
        </div>
      </section>

      <CoachDemo />

      <section
        aria-labelledby="faq-heading"
        className="mx-auto mt-28 max-w-3xl"
      >
        <h2
          data-reveal
          id="faq-heading"
          className="text-ink text-center text-3xl font-black tracking-tight sm:text-4xl"
        >
          Questions, answered
        </h2>
        <div className="mt-8 flex flex-col gap-3">
          {faqs.map((faq, i) => (
            <details
              key={faq.q}
              data-reveal
              style={delay(i * 70)}
              className="group rounded-chunky border-ink bg-bright-snow shadow-brutal-sm open:shadow-brutal border-2"
            >
              <summary className="rounded-chunky text-ink focus-visible:outline-ink flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-black focus-visible:outline-3 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
                {faq.q}
                <span
                  aria-hidden
                  className="border-ink bg-royal-gold-500 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-base leading-none transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="text-cool-sky-200 px-5 pb-5 text-sm leading-relaxed">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <div data-reveal="stamp" className="mt-16">
        <GlassCard
          brutal
          className="flex flex-col items-center gap-5 p-8 text-center sm:flex-row sm:justify-between sm:text-left"
        >
          <div>
            <h2 className="text-ink text-2xl font-black tracking-tight">
              Make your next deal a warm one.
            </h2>
            <p className="text-cool-sky-200 mt-1 max-w-xl">
              Creators and local brands, in one circle. Build a portfolio, find
              your mutuals, and pitch with confidence.
            </p>
          </div>
          <BrutalButton href="/sign-up" variant="primary" size="lg">
            Get started free
          </BrutalButton>
        </GlassCard>
      </div>
    </main>
  );
}
