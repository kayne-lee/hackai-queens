import Link from "next/link";

import { BrandHero } from "~/components/brand-hero";
import { CircleFlow } from "~/components/landing/circle-flow";
import { CoachDemo } from "~/components/landing/coach-demo";
import { HeroStage } from "~/components/landing/hero-stage";
import { LandingMotion } from "~/components/landing/motion";
import { PinnedSteps } from "~/components/landing/pinned-steps";
import { PortfolioDeck } from "~/components/landing/portfolio-deck";
import { BrutalButton } from "~/components/ui/brutal-button";
import { Card } from "~/components/ui/card";
import { SAMPLE_PORTFOLIO_SLUG } from "~/lib/sample";
import { db } from "~/server/db";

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
    a: "We look for brands in your city, like cafés, gyms and shops, and show you the ones other creators have already posted about.",
  },
  {
    q: "Which platforms do you support?",
    a: "You connect with TikTok. To find brands that work with creators, we also check local businesses' Instagram and TikTok posts.",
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

      <section className="relative">
        <BrandHero />

        <div className="relative mx-auto max-w-3xl text-center">
          <p
            className="cc-rise text-cool-sky-200 mx-auto mt-6 max-w-2xl text-lg leading-relaxed"
            style={{ animationDelay: "200ms" }}
          >
            See which of your mutuals already make videos for local brands, ask
            them for an intro, and send each brand a portfolio built for it.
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
          Warm intros through your mutuals
        </h2>
        <p className={sectionLede}>
          We check which of your mutuals have posted for local brands, then
          draft an intro you can send them.
        </p>
        <CircleFlow />
      </section>

      <PinnedSteps />

      <section aria-labelledby="fan-heading" className="mt-24 md:mt-8">
        <h2 id="fan-heading" className={sectionTitle}>
          One portfolio per brand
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
        className="mt-28 grid gap-8 md:grid-cols-[1fr_2fr] md:gap-12"
      >
        <h2
          id="faq-heading"
          className="text-ink text-3xl font-black tracking-tight sm:text-4xl"
        >
          Common questions
        </h2>
        <div className="flex flex-col gap-3">
          {faqs.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-chunky border-ink bg-bright-snow shadow-brutal-sm open:shadow-brutal border-2"
            >
              <summary className="rounded-chunky text-ink focus-visible:outline-ink flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-black focus-visible:outline-3 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
                {faq.q}
                <span
                  aria-hidden
                  className="border-ink bg-royal-gold-500 text-ink inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition-transform group-open:rotate-45"
                >
                  <svg
                    viewBox="0 0 12 12"
                    className="h-3 w-3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="square"
                  >
                    <path d="M6 1v10M1 6h10" />
                  </svg>
                </span>
              </summary>
              <p className="text-cool-sky-200 px-5 pb-5 text-sm leading-relaxed">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <Card className="mt-16 flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-ink text-2xl font-black tracking-tight">
            Start with your TikTok handle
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
