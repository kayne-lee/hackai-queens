import type { CSSProperties, ReactNode } from "react";

import { BrandMark } from "~/components/brand";
import { cn } from "~/lib/utils";

/**
 * The Personal Brand Plan chat (src/server/agents/brand-plan.ts),
 * shown as a scripted chat that plays out bubble by bubble when it scrolls
 * into view (`data-reveal` with staggered `--reveal-delay`). The transcript
 * is illustrative, so the chat panel is aria-hidden; the copy beside it says
 * what the chat does. The bubbles are the only scroll reveal on the page.
 */

function Bubble({
  from,
  delay,
  children,
}: {
  from: "me" | "coach";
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
      <div className="md:order-2">
        <h2
          id="coach-heading"
          className="text-ink text-3xl leading-[1.05] font-black tracking-tight sm:text-5xl"
        >
          A brand plan written with you
        </h2>
        <p className="text-cool-sky-200 mt-4 max-w-lg text-lg leading-relaxed">
          A short chat asks about your niche and audience one question at a
          time, then drafts a one-paragraph Personal Brand Plan in your voice. Nothing is
          saved until you approve it, and then it shows on your portfolio.
        </p>
      </div>

      <div
        aria-hidden
        className="border-ink bg-cool-sky-500 shadow-brutal-lg rounded-[1.75rem] border-2 p-4 sm:p-8"
      >
        <div className="rounded-chunky border-ink bg-bright-snow flex flex-col overflow-hidden border-2">
          <div className="border-ink flex items-center justify-between border-b-2 px-4 py-2.5">
            <span className="text-ink flex items-center gap-2 text-sm font-black">
              <BrandMark variant="flat" className="h-5 w-5" />
              Creator Circle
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
            <Bubble from="coach" delay={500}>
              Who watches you most: neighbours looking for spots, or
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
              <p className="text-sm font-black">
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
              Describe your content or ask for a change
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
