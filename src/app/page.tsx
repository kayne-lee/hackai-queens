import Link from "next/link";

const capabilities = [
  {
    tag: "01",
    title: "Warm intros through mutuals",
    body: "Stop cold-calling. See which people you follow follow you back, and ask them for an intro to the brands they already work with.",
    accent: "from-cool-sky-400 to-sky-blue-400",
  },
  {
    tag: "02",
    title: "Local brands & their UGC creators",
    body: "Discover local businesses and the creators they currently, recently, or previously partnered with — then reach the ones in your community.",
    accent: "from-rose-kiss-400 to-royal-gold-400",
  },
  {
    tag: "03",
    title: "Brands match with creators",
    body: "Drop an Instagram handle and we study your business, ask what you're after, and match you with local creators — on-platform creators first.",
    accent: "from-royal-gold-400 to-sky-blue-400",
  },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
      <section className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-cool-sky-800 bg-white/70 px-4 py-1.5 text-sm font-medium text-cool-sky-300">
          <span className="h-2 w-2 rounded-full bg-rose-kiss-500" />
          Warm intros beat cold outreach
        </span>

        <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-cool-sky-100 sm:text-6xl">
          Find brand deals through{" "}
          <span className="bg-linear-to-r from-cool-sky-400 via-sky-blue-500 to-rose-kiss-500 bg-clip-text text-transparent">
            people, not cold calls
          </span>
        </h1>

        <p className="mt-6 text-lg text-cool-sky-200">
          Turn your existing connections into warm introductions, discover local
          brands that already hire UGC creators, and build a targeted portfolio
          for every single pitch.
        </p>

        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/sign-up"
            className="w-full rounded-full bg-cool-sky-500 px-8 py-3 text-base font-semibold text-white shadow-lg shadow-cool-sky-800/30 transition hover:bg-cool-sky-400 sm:w-auto"
          >
            Join as a creator
          </Link>
          <Link
            href="/sign-up"
            className="w-full rounded-full border border-cool-sky-800 bg-white/70 px-8 py-3 text-base font-semibold text-cool-sky-200 transition hover:bg-white sm:w-auto"
          >
            I&apos;m a business
          </Link>
        </div>
      </section>

      <section className="mt-20 grid gap-5 md:grid-cols-3">
        {capabilities.map((item) => (
          <article
            key={item.tag}
            className="glass-surface rounded-3xl p-6"
          >
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full bg-linear-to-br ${item.accent} text-sm font-bold text-white`}
              >
                {item.tag}
              </span>
              <h2 className="text-lg font-semibold text-cool-sky-100">
                {item.title}
              </h2>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-cool-sky-200">
              {item.body}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
