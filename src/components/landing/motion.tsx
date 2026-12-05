"use client";

import { useEffect } from "react";

/**
 * The landing page's motion engine. Renders nothing; mount it once per page.
 *
 * 1. Reveals: every `[data-reveal]` gets `data-revealed` the first time it
 *    scrolls into view (IntersectionObserver, one-shot). Only the brand-plan chat
 *    bubbles use this; don't add reveals to headings, cards or lists.
 * 2. Scroll progress: every `[data-progress]` gets a live `--p` CSS variable
 *    (0 → 1), updated once per animation frame while scrolling:
 *    - `data-progress="view"`: 0 as the element's top enters the bottom of the
 *      viewport, 1 as its bottom leaves the top (orbit, portfolio deck).
 *    - `data-progress="scroll"`: viewports scrolled from the page top, not
 *      clamped (hero block parallax, so the resting frame is exactly 0).
 *    - `data-progress="pin"`: 0 when a tall pin track's top hits the viewport
 *      top, 1 when its bottom does (sticky scrollytelling). Tracks also get
 *      `data-step` = floor(p × data-steps), clamped, so CSS can switch scenes.
 *
 * Everything degrades: the CSS ("Landing motion" in globals.css) only hides
 * or offsets things while `html.cc-motion-on` is set, and that class is never
 * set with reduced motion, so no-JS, pre-hydration and reduced-motion
 * visitors get a complete static page.
 */
export function LandingMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const root = document.documentElement;

    // ── Reveals ───────────────────────────────────────────────────────────
    const reveals = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]"),
    );
    // Anything already on screen shows straight away, before hiding kicks
    // in, so above-the-fold content never flashes out.
    const pending = reveals.filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) {
        el.dataset.revealed = "";
        return false;
      }
      return true;
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.revealed = "";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    pending.forEach((el) => observer.observe(el));

    // ── Scroll progress ───────────────────────────────────────────────────
    const tracked = Array.from(
      document.querySelectorAll<HTMLElement>("[data-progress]"),
    );
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      for (const el of tracked) {
        const r = el.getBoundingClientRect();
        // Skip work for anything well off screen.
        if (r.bottom < -vh || r.top > vh * 2) continue;
        let p: number;
        if (el.dataset.progress === "scroll") {
          // Viewports scrolled since the page top (hero blocks: 0 at rest).
          el.style.setProperty("--p", (window.scrollY / vh).toFixed(4));
          continue;
        }
        if (el.dataset.progress === "pin") {
          const travel = r.height - vh;
          p = travel > 0 ? -r.top / travel : 0;
        } else {
          p = (vh - r.top) / (vh + r.height);
        }
        p = Math.min(1, Math.max(0, p));
        el.style.setProperty("--p", p.toFixed(4));
        const steps = Number(el.dataset.steps);
        if (steps > 0) {
          const step = String(Math.min(steps - 1, Math.floor(p * steps)));
          if (el.dataset.step !== step) el.dataset.step = step;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    root.classList.add("cc-motion-on");

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      root.classList.remove("cc-motion-on");
    };
  }, []);

  return null;
}
