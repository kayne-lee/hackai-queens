# Using the Creator Circle loaders on the website

The loaders were designed and animated in Figma (section **Creator Circle — Loaders**,
[open in Figma](https://www.figma.com/design/H48dEHSW5cDvnTXA18wvTe/UI-UX-Workspace--Copy-?node-id=7050-2273)).
This folder has working website versions of the same six loaders.

| File | What it is |
|---|---|
| `loaders.css` | All six loaders as plain CSS. No libraries needed. |
| `index.html` | Demo page showing every loader running, with markup to copy. |
| `README.md` | This guide. |

To see the demo, run `pnpm dev` and open <http://localhost:3000/brand/loaders/index.html>.

## Do I download them from Figma?

No. Figma animations are a **design reference**, not files the website can use directly.
There are three ways to get a Figma animation onto a site:

1. **Rebuild it in CSS (what we did, recommended).** The animation is written as CSS
   keyframes that copy the timing from Figma. The files are tiny, it stays sharp at any size,
   colours can change with CSS, and it loops forever. This is how almost every website does loaders.
2. **Export a video from Figma** (Export → MP4). Fine for the pitch intro, bad for loaders: the
   files are heavy, there's no transparent background, and it can't change colour or size cleanly.
3. **Export Lottie JSON** using a Figma plugin (e.g. LottieFiles) and play it with the
   `lottie-react` package. Good for complex illustrations, but it adds a library and is overkill here.

So the workflow is: **design in Figma, then rebuild in CSS.** When a loader changes in Figma, update
the matching keyframes in `loaders.css` (each section is labelled 01–06 like the Figma frames).

## Adding them to the Next.js app

### 1. Load the CSS

Move the CSS out of `public/` so Next.js bundles it, then import it once in the root layout:

```bash
cp public/brand/loaders/loaders.css src/styles/loaders.css
```

```tsx
// src/app/layout.tsx
import "~/styles/globals.css";
import "~/styles/loaders.css";
```

(You could instead paste the contents at the bottom of `src/styles/globals.css`.)

### 2. Use the markup in JSX

Copy the markup from `index.html`, then change it for React:

- `class=` becomes `className=`
- `style="--value: 64"` becomes `style={{ "--value": 64 } as React.CSSProperties}`
- `aria-label` and `role` stay the same

Example: a component for the logo spinner and page loader:

```tsx
// src/components/ui/loaders.tsx
const ARC_A = "M0.5 80.5H26A58 58 0 0 0 84 22.5V4.5H56V22.5A30 30 0 0 1 26 52.5H0.5Z";
const ARC_B = "M135.5 55.5H109A58 58 0 0 0 51 113.5V131.5H79V113.5A30 30 0 0 1 109 83.5H135.5Z";

export function MarkSpinner({ size = 40 }: { size?: number }) {
  return (
    <svg className="cc-spinner" viewBox="0 0 136 136" width={size} height={size} role="status" aria-label="Loading">
      <path d={ARC_A} className="cc-fill" fill="#5aa9e6" />
      <path d={ARC_B} className="cc-fill" fill="#ff6392" />
    </svg>
  );
}

export function PageLoader({ label = "Finding your circle…" }: { label?: string }) {
  return (
    <div className="cc-page-loader" role="status">
      <svg className="cc-mark" viewBox="0 0 136 136" aria-hidden="true">
        <g className="cc-arc-a">
          <path d={ARC_A} className="cc-shadow" transform="translate(4.8 4.8)" />
          <path d={ARC_A} className="cc-fill" fill="#5aa9e6" />
        </g>
        <g className="cc-arc-b">
          <path d={ARC_B} className="cc-shadow" transform="translate(4.8 4.8)" />
          <path d={ARC_B} className="cc-fill" fill="#ff6392" />
        </g>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function ScrapeProgress({ step, value, meta }: { step: string; value?: number; meta?: string }) {
  const indeterminate = value === undefined;
  return (
    <div className={`cc-progress${indeterminate ? " cc-progress--indeterminate" : ""}`} role="progressbar"
         aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <span className="cc-progress__step">{step}</span>
      <div className="cc-progress__track">
        <div className="cc-progress__bar" style={{ "--value": value ?? 0 } as React.CSSProperties} />
      </div>
      {meta && <span className="cc-progress__meta">{meta}</span>}
    </div>
  );
}
```

### 3. Where each loader goes

| Loader | Use it for | Where in the app |
|---|---|---|
| 01 Page loader | Whole page is loading | Add `src/app/loading.tsx` returning `<PageLoader />`, and Next shows it automatically during route changes |
| 02 Mark spinner | Small waits | Next to a field while `previewSocial` runs, small async actions |
| 03 Bouncing blocks | "Thinking" moments | `portfolio.generateForBusiness`, matching |
| 04 Scrape progress | Long jobs with steps | Business dashboard discovery timeline: show the latest `progress` step label from `business.discoveryStatus` |
| 05 Skeleton card | Lists that are loading | Match list / portfolio grid while the tRPC query `isLoading` |
| 06 Busy button | Button was pressed | `BrutalButton` while `mutation.isPending`: add `<span className="cc-busy-dots">…</span>` and `disabled` |

Example with tRPC:

```tsx
const matches = api.business.listMatches.useQuery();
if (matches.isLoading) return <div className="cc-skeleton" aria-hidden="true">…</div>;
```

## Accessibility

- Loaders that replace content have `role="status"` and a label, so screen readers say "Loading".
- Purely decorative parts use `aria-hidden="true"`.
- People who turn off animations in their OS settings (`prefers-reduced-motion`) get a still
  version automatically. This is handled at the bottom of `loaders.css`.
