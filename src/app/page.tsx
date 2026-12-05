import { BRAND, BrandMark } from "~/components/brand";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";

const capabilities = [
  {
    tag: "01",
    title: "Warm intros through mutuals",
    body: "Stop cold-calling. See which people you follow follow you back, and ask them for an intro to the brands they already work with.",
    accent: "bg-cool-sky-500",
  },
  {
    tag: "02",
    title: "Local brands & their UGC creators",
    body: "Discover local businesses and the creators they currently, recently, or previously partnered with — then reach the ones in your community.",
    accent: "bg-rose-kiss-500",
  },
  {
    tag: "03",
    title: "Brands match with creators",
    body: "Drop an Instagram handle and we study your business, ask what you're after, and match you with local creators — on-platform creators first.",
    accent: "bg-royal-gold-500",
  },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
      <section className="relative isolate">
        {/* Crisp brutalist accents — also give the glass something to refract. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -left-2 top-8 hidden h-20 w-20 rotate-12 rounded-chunky border-2 border-ink bg-rose-kiss-500 shadow-brutal md:block"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute right-0 top-32 hidden h-14 w-14 -rotate-12 rounded-chunky border-2 border-ink bg-cool-sky-500 shadow-brutal md:block"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-6 right-24 hidden h-10 w-10 rotate-6 rounded-chunky border-2 border-ink bg-royal-gold-500 shadow-brutal-sm md:block"
        />

        <div className="relative mx-auto max-w-3xl text-center">
          <Badge tone="gold">
            <span className="h-2 w-2 rounded-full bg-rose-kiss-500" />
            {BRAND.promise}
          </Badge>

          <h1 className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6">
            <BrandMark className="h-20 w-20 sm:h-28 sm:w-28" />
            <span className="text-5xl font-black leading-none tracking-[-0.035em] text-ink sm:text-7xl">
              {BRAND.name}
            </span>
          </h1>

          <p className="mt-6 text-2xl font-bold tracking-tight text-ink sm:text-4xl">
            Turn your circle into{" "}
            <span className="bg-royal-gold-500 px-2 text-ink [box-decoration-break:clone]">
              brand deals.
            </span>
          </p>

          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-cool-sky-200">
            Your mutuals already know the brands you want to work with.
            Creator Circle turns those connections into warm intros, finds
            local businesses that already hire UGC creators, and builds a
            targeted portfolio for every pitch.
          </p>

          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <BrutalButton
              href="/sign-up"
              size="lg"
              variant="primary"
              className="w-full sm:w-auto"
            >
              Join as a creator
            </BrutalButton>
            <BrutalButton
              href="/sign-up"
              size="lg"
              variant="ghost"
              className="w-full sm:w-auto"
            >
              I&apos;m a business
            </BrutalButton>
          </div>
        </div>
      </section>

      <section aria-labelledby="intro-heading" className="mt-20">
        <h2 id="intro-heading" className="sr-only">
          Meet {BRAND.name}
        </h2>
        <div className="mx-auto max-w-4xl overflow-hidden rounded-chunky border-2 border-ink bg-bright-snow shadow-brutal-lg">
          <video
            src="/brand/intro.mp4"
            className="block aspect-video w-full"
            autoPlay
            muted
            loop
            playsInline
            controls
            preload="metadata"
            aria-label={`${BRAND.name} intro: ${BRAND.tagline}`}
          />
        </div>
      </section>

      <section className="mt-20 grid gap-6 md:grid-cols-3">
        {capabilities.map((item) => (
          <GlassCard key={item.tag} brutal className="flex flex-col p-6">
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-chunky border-2 border-ink text-sm font-black text-ink shadow-brutal-sm ${item.accent}`}
              >
                {item.tag}
              </span>
              <h2 className="text-lg font-black leading-tight text-ink">
                {item.title}
              </h2>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-cool-sky-200">
              {item.body}
            </p>
          </GlassCard>
        ))}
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
        <BrutalButton href="/sign-up" variant="accent" size="lg">
          Get started free
        </BrutalButton>
      </GlassCard>
    </main>
  );
}
