import type { CSSProperties, ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import { BrutalButton } from "~/components/ui/brutal-button";
import { cn } from "~/lib/utils";

/**
 * "Meet Nova": the Personal Brand Plan coach (src/server/agents/brand-plan.md),
 * shown as a scripted chat that plays out bubble by bubble when it scrolls
 * into view (`data-reveal` with staggered `--reveal-delay`). The transcript
 * is illustrative, so the chat panel is aria-hidden; the copy beside it says
 * what Nova does.
 */

const FEATURES = [
  {
    title: "Finds your lane",
    body: "Nova asks one question at a time about your niche, audience and style.",
  },
  {
    title: "Writes your plan",
    body: "It drafts your Personal Brand Plan in your own voice, ready to edit.",
  },
  {
    title: "You approve it",
    body: "Nothing is saved until you say so. Then it shows on your portfolio.",
  },
];

function Bubble({
  from,
  delay,
  children,
}: {
  from: "me" | "nova";
  delay: number;
  children: ReactNode;
}) {
  return (
    <div
      data-reveal="bubble"
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
      className={cn(
        "rounded-chunky border-ink text-ink max-w-[85%] border-2 px-3 py-2 text-sm leading-snug",
        from === "me"
          ? "bg-cool-sky-500 self-end rounded-br-md"
          : "bg-bright-snow shadow-brutal-sm self-start rounded-bl-md",
      )}
    >
      {children}
    </div>
  );
}

export function CoachDemo() {
  return (
    <section
      aria-labelledby="coach-heading"
      className="mt-28 grid items-center gap-10 md:grid-cols-2"
    >
      <div data-reveal className="md:order-2">
        <p className="text-rose-kiss-300 flex items-center gap-2 text-xs font-black tracking-[0.2em] uppercase">
          <BrandMark variant="flat" className="h-5 w-5" />
          Meet Nova
        </p>
        <h2
          id="coach-heading"
          className="text-ink mt-2 text-3xl leading-[1.05] font-black tracking-tight sm:text-5xl"
        >
          Your brand coach, built into your profile.
        </h2>
        <p className="text-cool-sky-200 mt-4 max-w-lg text-lg leading-relaxed">
          Not sure how to pitch yourself? Chat with Nova and leave with a clear
          plan brands can read in ten seconds.
        </p>
        <ul className="mt-6 flex flex-col gap-4">
          {FEATURES.map((f, i) => (
            <li
              key={f.title}
              data-reveal
              style={{ "--reveal-delay": `${120 + i * 90}ms` } as CSSProperties}
              className="flex gap-3"
            >
              <span
                aria-hidden
                className="border-ink bg-royal-gold-500 text-ink mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-xs font-black"
              >
                ✓
              </span>
              <span>
                <span className="text-ink block font-black">{f.title}</span>
                <span className="text-cool-sky-200 block text-sm">
                  {f.body}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <BrutalButton
          href="/sign-up"
          variant="primary"
          className="mt-8"
        >
          Build My Brand Plan
        </BrutalButton>
      </div>

      <div
        aria-hidden
        className="border-ink bg-cool-sky-500 shadow-brutal-lg rounded-[1.75rem] border-2 p-4 sm:p-8"
      >
        <div className="rounded-chunky border-ink bg-bright-snow flex flex-col overflow-hidden border-2">
          <div className="border-ink flex items-center justify-between border-b-2 px-4 py-2.5">
            <span className="text-ink flex items-center gap-2 text-sm font-black">
              <BrandMark variant="flat" className="h-5 w-5" />
              Nova
            </span>
            <span className="border-ink bg-royal-gold-500 text-ink rounded-md border-2 px-1.5 text-[10px] font-black uppercase">
              Brand plan
            </span>
          </div>
          <div className="flex min-h-[22rem] flex-col gap-2.5 bg-[radial-gradient(var(--color-cool-sky-800)_1px,transparent_1px)] bg-size-[14px_14px] p-4">
            <Bubble from="me" delay={0}>
              i make food videos in queens. how do i get local brands to notice
              me?
            </Bubble>
            <Bubble from="nova" delay={500}>
              Love that. Who watches you most: neighbours looking for spots, or
              people who cook at home?
            </Bubble>
            <Bubble from="me" delay={1100}>
              neighbours! mostly cheap eats + bakeries
            </Bubble>
            <div
              data-reveal="bubble"
              style={{ "--reveal-delay": "1700ms" } as CSSProperties}
              className="rounded-chunky border-ink bg-royal-gold-500 text-ink shadow-brutal self-start border-2 p-3"
            >
              <p className="text-[10px] font-black tracking-[0.14em] uppercase">
                Proposed plan
              </p>
              <p className="mt-1 text-sm leading-snug">
                I&apos;m the go-to guide for cheap eats and bakeries in Queens.
                I make short, honest first-bite videos for neighbours…
              </p>
              <span className="border-ink bg-bright-snow mt-2 inline-block rounded-md border-2 px-2 py-0.5 text-xs font-black">
                Approve &amp; save
              </span>
            </div>
            <div
              data-reveal="bubble"
              style={{ "--reveal-delay": "2200ms" } as CSSProperties}
              className="rounded-chunky border-ink bg-bright-snow text-cool-sky-300 mt-auto flex items-center gap-2 border-2 px-3 py-2 text-sm"
            >
              Ask Nova anything…
              <span className="cc-typing ml-auto flex gap-1">
                <span className="bg-ink h-1.5 w-1.5 rounded-full" />
                <span className="bg-ink h-1.5 w-1.5 rounded-full" />
                <span className="bg-ink h-1.5 w-1.5 rounded-full" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
