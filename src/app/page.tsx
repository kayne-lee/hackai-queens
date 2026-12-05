import Link from "next/link";
import type { CSSProperties } from "react";

import { BrandHero } from "~/components/brand-hero";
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

const steps = [
  {
    title: "Connect your socials",
    body: "Add your TikTok handle and we import your 10 latest videos to start your portfolio.",
    accent: "bg-cool-sky-500",
  },
  {
    title: "Find your way in",
    body: "Add your mutuals. We spot the ones who've worked with local brands and draft the intro message for you to copy.",
    accent: "bg-royal-gold-500",
  },
  {
    title: "Pitch warm",
    body: "Ask for the intro and share a portfolio built for that brand. You send every message yourself.",
    accent: "bg-rose-kiss-500",
  },
];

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
    q: "What does \"local\" mean?",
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
      <section className="relative isolate">
        {/* Crisp brutalist accents — also give the glass something to refract. */}
        <div
          aria-hidden
          className="cc-blob pointer-events-none absolute -left-2 top-8 hidden h-20 w-20 lg:block"
          style={{ animationDelay: "0ms" }}
        >
          <div
            style={{ "--float-dur": "2s" } as CSSProperties}
            className="h-full w-full rotate-12 rounded-chunky border-2 border-ink bg-rose-kiss-500 shadow-brutal"
          />
        </div>
        <div
          aria-hidden
          className="cc-blob pointer-events-none absolute right-0 top-32 hidden h-14 w-14 lg:block"
          style={{ animationDelay: "70ms" }}
        >
          <div
            style={{ "--float-dur": "1.6s" } as CSSProperties}
            className="h-full w-full -rotate-12 rounded-chunky border-2 border-ink bg-cool-sky-500 shadow-brutal"
          />
        </div>
        <div
          aria-hidden
          className="cc-blob pointer-events-none absolute -bottom-6 right-24 hidden h-10 w-10 lg:block"
          style={{ animationDelay: "140ms" }}
        >
          <div
            style={{ "--float-dur": "1.8s" } as CSSProperties}
            className="h-full w-full rotate-6 rounded-chunky border-2 border-ink bg-royal-gold-500 shadow-brutal-sm"
          />
        </div>

        <BrandHero />

        <div className="relative mx-auto max-w-3xl text-center">
          <p
            className="cc-rise mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-cool-sky-200"
            style={{ animationDelay: "350ms" }}
          >
            <strong className="font-bold text-ink">
              Warm intros to local brands, through people you already know.
            </strong>{" "}
            Brands drop a handle and get matched with local creators who fit.
          </p>

          <div
            className="cc-nudge mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            style={{ animationDelay: "400ms" }}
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
              className="cc-nudge mt-5 text-sm font-bold text-cool-sky-200"
              style={{ animationDelay: "450ms" }}
            >
              <Link
                href={sampleHref}
                className="underline decoration-rose-kiss-500 decoration-2 underline-offset-4 hover:text-ink"
              >
                See a sample portfolio →
              </Link>
            </p>
          ) : null}
        </div>
      </section>

      <section
        aria-label="Who it's for"
        className="mt-20 grid gap-6 md:grid-cols-2"
      >
        {audiences.map((audience) => (
          <GlassCard
            key={audience.id}
            brutal
            className="flex flex-1 flex-col p-6 sm:p-8"
          >
            <span
              className={`self-start rounded-lg border-2 border-ink px-2.5 py-1 text-xs font-black uppercase tracking-wide text-ink shadow-brutal-sm ${audience.accent}`}
            >
              {audience.label}
            </span>
            <h2 className="mt-4 text-2xl font-black tracking-tight text-ink">
              {audience.title}
            </h2>
            <ol className="mt-6 flex flex-1 flex-col gap-5">
              {audience.points.map((point, i) => (
                <li key={point.title} className="flex gap-4">
                  <span
                    aria-hidden
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-chunky border-2 border-ink text-sm font-black text-ink shadow-brutal-sm ${audience.accent}`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3 className="font-black leading-tight text-ink">
                      {point.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-cool-sky-200">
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
        ))}
      </section>

      <section aria-labelledby="how-heading" className="mt-24">
        <p className="text-center text-xs font-black uppercase tracking-[0.2em] text-rose-kiss-300">
          How it works
        </p>
        <h2
          id="how-heading"
          className="mt-2 text-center text-3xl font-black tracking-tight text-ink sm:text-4xl"
        >
          From follower list to brand deal
        </h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="relative rounded-chunky border-2 border-ink bg-bright-snow p-6 shadow-brutal"
            >
              <span
                aria-hidden
                className={`inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink text-lg font-black text-ink shadow-brutal-sm ${step.accent}`}
              >
                {i + 1}
              </span>
              <h3 className="mt-4 text-lg font-black leading-tight text-ink">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-cool-sky-200">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="faq-heading"
        className="mx-auto mt-24 max-w-3xl"
      >
        <h2
          id="faq-heading"
          className="text-center text-3xl font-black tracking-tight text-ink sm:text-4xl"
        >
          Questions, answered
        </h2>
        <div className="mt-8 flex flex-col gap-3">
          {faqs.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-chunky border-2 border-ink bg-bright-snow shadow-brutal-sm open:shadow-brutal"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-chunky px-5 py-4 font-black text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
                {faq.q}
                <span
                  aria-hidden
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-royal-gold-500 text-base leading-none transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="px-5 pb-5 text-sm leading-relaxed text-cool-sky-200">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <GlassCard
        brutal
        rootClassName="mt-16"
        className="flex flex-col items-center gap-5 p-8 text-center sm:flex-row sm:justify-between sm:text-left"
      >
        <div>
          <h2 className="text-2xl font-black tracking-tight text-ink">
            Make your next deal a warm one.
          </h2>
          <p className="mt-1 max-w-xl text-cool-sky-200">
            Creators and local brands, in one circle. Build a portfolio, find
            your mutuals, and pitch with confidence.
          </p>
        </div>
        <BrutalButton href="/sign-up" variant="primary" size="lg">
          Get started free
        </BrutalButton>
      </GlassCard>
    </main>
  );
}
