import type { ReactNode } from "react";
import {
  IntrosScreen,
  PhoneFrame,
  PortfolioScreen,
  TikTokProfileScreen,
} from "~/components/landing/phone";
import type { CSSProperties } from "react";

/**
 * "How it works" as split scrollytelling (md and up): a ~300vh track pins a
 * two-column stage. Left, a step rail whose ink fill follows scroll (`--p`)
 * and whose active step (`data-step` from LandingMotion) lights up; right, a
 * phone that swaps screens: the creator's real TikTok profile importing,
 * mutuals with a drafted intro, then the finished portfolio. Small screens,
 * no-JS and reduced motion get the plain list + finished portfolio. CSS:
 * "Pinned steps" in globals.css.
 */

const STEPS = [
  {
    title: "Connect your socials",
    body: "Add your TikTok handle and we import your 10 latest videos to start your portfolio.",
    accent: "var(--color-cool-sky-500)",
  },
  {
    title: "Find your way in",
    body: "Add your mutuals. We spot the ones who've worked with local brands and draft the intro message for you to copy.",
    accent: "var(--color-royal-gold-500)",
  },
  {
    title: "Pitch warm",
    body: "Ask for the intro and share a portfolio built for that brand. You send every message yourself.",
    accent: "var(--color-rose-kiss-500)",
  },
];

const SCREENS: { node: ReactNode; dark?: boolean }[] = [
  { node: <TikTokProfileScreen importing /> },
  { node: <IntrosScreen /> },
  { node: <PortfolioScreen /> },
];

export function PinnedSteps() {
  return (
    <section
      aria-labelledby="how-heading"
      data-progress="pin"
      data-steps={STEPS.length}
      className="cc-pin relative mt-28 md:h-[300vh]"
    >
      <div className="grid items-center gap-10 md:sticky md:top-20 md:h-[calc(100vh-5rem)] md:grid-cols-[1fr_auto] md:gap-16">
        <div>
          <p className="text-rose-kiss-300 text-xs font-black tracking-[0.2em] uppercase">
            How it works
          </p>
          <h2
            id="how-heading"
            className="text-ink mt-2 max-w-md text-3xl leading-[1.05] font-black tracking-tight sm:text-5xl"
          >
            From follower list to brand deal
          </h2>

          <ol className="mt-8 flex flex-col gap-6">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                data-at={i}
                className="cc-step relative pl-14"
                style={{ "--i": i, "--dot": step.accent } as CSSProperties}
              >
                {/* Rail segment from this dot's centre to the next one's,
                    filled by scroll (`--p`). The last step has none. */}
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden
                    className="border-ink bg-bright-snow absolute top-5 left-[calc(1.25rem-3px)] h-[calc(100%+1.5rem)] w-1.5 rounded-full border-2"
                  >
                    <span className="cc-rail-fill bg-ink absolute inset-x-0 top-0 block h-full rounded-full" />
                  </span>
                )}
                <span
                  aria-hidden
                  className="cc-step-dot border-ink text-ink shadow-brutal-sm absolute top-0 left-0 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 text-base font-black tabular-nums"
                >
                  {i + 1}
                </span>
                <div className="cc-step-text">
                  <h3 className="text-ink text-xl leading-tight font-black sm:text-2xl">
                    {step.title}
                  </h3>
                  <p className="text-cool-sky-200 mt-1.5 max-w-sm text-base leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div
          aria-hidden
          className="relative mx-auto hidden h-[min(36rem,calc(100vh-9rem))] md:block"
        >
          <div className="cc-step-tilt h-full">
            <PhoneFrame className="h-full w-auto">
              <div className="relative flex-1">
                {SCREENS.map((screen, i) => (
                  <div
                    key={i}
                    data-screen={i}
                    className="cc-screen absolute inset-0 flex flex-col"
                  >
                    {screen.node}
                  </div>
                ))}
              </div>
            </PhoneFrame>
          </div>
        </div>
      </div>
    </section>
  );
}
