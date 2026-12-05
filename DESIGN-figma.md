# DESIGN-figma.md — UGC Portfolio Builder (Figma → React/Tailwind)

**Source file:** Figma "UGC Portfolio Builder (Desktop)" · file key `1LDJm26GVNx4JchnpfsFv1` · page `Page 1`
**Main frame:** `Portfolio/Page — Desktop` — node **`5:16`** — **1440 × 3336** (COMPONENT, all 3 theme modes bound to variables)
**Theme previews:** `Same portfolio, different styles` — node **`7:1119`** (Grape `7:1125`, Verde `7:1326`/`7:922`, Midnight `7:1527`; all 720-wide 0.5× scalings except `7:922` which is 1:1)
**Extracted:** 2026-12-05 with `figma-cli extract` (2640 nodes, 22 variables in 2 collections) + per-node dumps
**Screenshots:** `public/figma-ref/` (see §12)

Legend: **✅ measured** = read from Figma node properties. **≈ inferred** = not in the file (responsive, charts, mobile); implement to the nearest measured pattern.

---

## 1. What this design is

A **one-page, single-scroll UGC creator portfolio** ("pitch page") built for a *specific* local business. It is not a generic link-in-bio: the whole page is personalised to one business (`Made for Verde Taqueria`, `Two videos I would shoot for you`, a CTA that names the business).

Distinctive traits, in order of importance:

1. **Theme-bound design system.** Every colour and both font families are Figma variables with **3 modes** — `Grape`, `Verde`, `Midnight` (light-lilac / light-sage / dark). Same layout, same numbers, completely different feel.
2. **Phone-as-video-tile.** Work samples are not 16:9 cards — each clip is a **hand-built iPhone bezel** (notch "dynamic island", side buttons) filled with a **two-stop brand gradient placeholder** instead of a video still. Huge radii (44/52 px), 1.5 px graphite rim, one soft shadow.
3. **A tiny, strict type system.** One heading family + one body family per theme; only **5 sizes** carry the whole page (60 / 42 / 40 / 22 / 19) plus 6 UI sizes (20 / 16 / 15 / 14 / 13 / 12).
4. **Soft flat cards on tinted paper.** No glass, no blur. Cards are `surface` + **1.5 px `border`** + 20–24 px radius, with **no shadow**. Only the phone and one floating stat chip cast a shadow.
5. **Restrained accent use.** Accent appears only in: nav CTA, the eyebrow labels, tag text, stat chip numbers, idea numbers, the CTA band, and the gradient itself.
6. **Personalisation beats chrome.** Nav is the creator handle + 4 anchors; no footer nav — two 13 px lines.

---

## 2. Page layout — desktop 1440 ✅

Canvas 1440 wide, **120 px side gutters → 1200 px content column** for every section.
Page height **3336** (Grape/Poppins) / **3271** (Verde) — the delta comes from font metrics, so **do not hard-code section heights**; use padding + type metrics.

| # | Section | y | h | Padding (T/R/B/L) | Gap | Background |
|---|---|---|---|---|---|---|
| 1 | `Nav` | 0 | 107 | 28 / 120 / 28 / 120 | – (space-between) | page `bg`, no border |
| 2 | `Hero` | 107 | 836 | 40 / 120 / 96 / 120 | 72 | page `bg` |
| 3 | `Numbers` | 943 | 478 | 72 / 120 / 72 / 120 | 28 | **`surface`** (full-bleed band) |
| 4 | `Video portfolio` | 1421 | 976 | 88 / 120 / 88 / 120 | 24 | page `bg` |
| 5 | `Brands` | 2397 | 205 | 24 / 120 / 72 / 120 | 24 | page `bg` |
| 6 | `Ideas` | 2602 | 418 | 48 / 120 / 88 / 120 | 28 | page `bg` |
| 7 | `CTA` (band + footer) | 3020 | 316 | 0 / 120 / 56 / 120 | 32 | page `bg`; band = `accent` |
| | **Total** | | **3336** | | | |

Notes:
- **The only full-bleed band is `Numbers`** (white in light themes, `#1c1e29` in Midnight). It is a plain rectangle — square corners, no border, no inner card.
- No section dividers or hairlines anywhere.
- Section order is fixed: **nav → hero → numbers → work grid → brands → ideas → CTA → 1-line footer**.

### Section mapping (for the requested template sections)

| Requested section | In this file |
|---|---|
| header / hero | `Nav` + `Hero` (hero carries a 1-paragraph **about** in `Intro`, 19/155%) |
| about | **no standalone section** — the about copy is the hero intro; the long-form bio/brand plan lives in the app, not on the public page |
| work / videos grid | `Video portfolio` — 4 phone tiles, 4-up |
| stats | `Numbers` band — 4 stat cards + "Best formats" tags |
| charts | **absent** (see §6.12) |
| brands | `Brands` — 2 logo chips + 1 dashed "Your brand next?" chip |
| contact | `CTA` band (headline + ghost button + email) |
| footer | 20 px, 2 muted lines |

### Section internals ✅

**Nav** — 3 children, `space-between`, vertically centered
- Left: logo lockup — 38×38 mark (`accent`, r12, letter **N** 20/Bold white) + handle `naveini.ugc` (heading family, 20/Bold, `text`), gap 10
- Center: 4 links — `Work · Numbers · Ideas · Contact`, body 15/Medium, `muted`, gap **36**
- Right: primary button `Work with me`

**Hero** — 2 columns, gap 72, cross-axis centered
- Left `Hero copy`: **688 wide**, vertical, gap **24**
  1. Tag (soft) — `Made for Verde Taqueria`
  2. Headline — **60/112%** Bold, `text`, wraps to 3 lines (`Hola, Verde Taqueria.` / `Here's food content` / `that fits your brand.`)
  3. Intro — 19/155% Regular, `muted`, 2 lines (688 wide)
  4. Actions — 2 buttons, gap 12: primary `Book a shoot`, ghost `See my work`
  5. Proof — 14/Medium `muted`: `86K avg. views per video` `·` `Replies within 24h`, gap 20
- Right `Hero media`: **fixed 440 × 700**, absolutely positioned children
  - `Phone` 320×660 at **(x 70, y 20)**
  - `Floating stat` 155×95 at **(x 0, y 120)** → overlaps the phone's left edge by 85 px
  - Left column + 72 + 440 = 1200 exactly.

**Numbers** — vertical, gap 28
- Eyebrow 13/Bold `accent`, **letter-spacing 12%**, typed in caps: `THE NUMBERS SO FAR`
- Heading 40/Bold `text`: `Real reach, with a local audience.`
- `Stats` row: 4 × **282×136**, gap 24 → 4×282 + 3×24 = 1200
- `Best formats:` 14/Medium `muted` + 4 soft tags, gap 10, vertically centered

**Video portfolio** — vertical, gap 24
- Header (1200 × 90): eyebrow `SELECTED WORK` + heading 40/Bold (`Four clips that fit your brand`), inner gap 10
- `Clips` row: **4 × 282 wide, gap 24**, each `Portfolio/Video Card` is a *phone only, no card box* — phone, then title/meta/engagement on the page background. Card height 686 (phone 572 + gaps).

**Brands** — vertical, gap 24
- Eyebrow `BRANDS I'VE WORKED WITH`
- Chips row, gap 16: `@mayaeats` (183×65), `@leobrews` (171×65), `Your brand next?` (231×65)

**Ideas** — vertical, gap 28
- Eyebrow `MADE FOR VERDE TAQUERIA`
- Heading 40/Bold: `Two videos I would shoot for you`
- 2 cards, gap 24, each **588 × 146** (2×588 + 24 = 1200)

**CTA** — vertical, gap 32
- `CTA band` 1200 × 208
- `Footer` 1200 × 20, `space-between`, 13/Regular `muted`

---

## 3. Colour

### 3.1 Theme modes (Figma collection `Portfolio Theme`, 11 vars, 3 modes) ✅

| Token | Grape (default) | Verde | Midnight |
|---|---|---|---|
| `color/bg` — page background | `#f5f1ff` | `#f4f6ec` | `#111219` |
| `color/surface` — cards + Numbers band | `#ffffff` | `#ffffff` | `#1c1e29` |
| `color/text` — headings / primary text | `#1b1530` | `#1d2a1b` | `#f4f4f8` |
| `color/muted` — body, labels, nav links | `#6b6585` | `#5e6a55` | `#a2a5b9` |
| `color/accent` — buttons, eyebrows, CTA band | `#7c5cfc` | `#2e7d4f` | `#ff5c8a` |
| `color/accent-2` — gradient end / CTA blobs | `#ff8a5b` | `#f4a73b` | `#6c7bff` |
| `color/accent-soft` — tags, idea number chip | `#ece6ff` | `#e2efdd` | `#2a2238` |
| `color/border` — all card borders | `#e4ddf7` | `#dce5d2` | `#2e3142` |
| `color/on-accent` | `#ffffff` | `#ffffff` | `#ffffff` |
| `font/heading` | `Poppins` | `Playfair Display` | `Space Grotesk` |
| `font/body` | `Poppins` | `DM Sans` | `Inter` |

Surface usage rules: **page `bg`** for Nav / Hero / Work / Brands / Ideas / CTA; **`surface`** only for the Numbers band, stat cards, brand chips, idea cards, video caption card, floating stat, buttons that are "ghost" style.

### 3.2 Engine-agnostic (identical in all 3 themes) ✅

| Role | Value |
|---|---|
| Phone body | `#0e0e12` |
| Phone rim / bezel stroke | `#3a3a42` @ 1.5 px |
| Phone side buttons | `#2a2a30` |
| Dynamic island | `#000000` |
| Play triangle (inside the white circle) | `#0f2340` — always navy, even in Midnight |
| Play circle | `#ffffff` |
| Video scrim | `linear-gradient(180deg, transparent 45%, rgba(0,0,0,.45) 100%)` |
| Video gradient placeholder | `accent → accent-2` (see §6.3) |
| Shadow | `0 14px 36px rgba(26,20,51,0.10)` (`#1a1433` @ 10%) |

### 3.3 App chrome palette (the *builder*, not the portfolio) ✅

Collection `UGC Connections`: `app/navy #0f2340` · `app/paper #f6f7fa` · `app/white #ffffff` · `app/yellow #ffe27a` · `app/blue #78aeea` · `app/pink #ee7398` · `app/red #c8213a` · `app/grid #e5e8ee` · `app/slate #4b5c78` · `app/lilac #ece8ff` · `app/mint #d6f2e2`.
The builder UI is **neobrutalist**: 2.5 px navy border, `3px 4px 0 #0f2340` hard shadow, Public Sans UI text, Archivo for wordmark/headers. Keep this for app surfaces; the portfolio template uses §3.1 only.

---

## 4. Typography

Families (all Google Fonts): **Poppins**, **Playfair Display**, **DM Sans**, **Space Grotesk**, **Inter**, plus **Public Sans** and **Archivo** for the app chrome. Local fonts are unavailable in this setup — load from Google Fonts.

Weights used: `400 Regular`, `500 Medium`, `700 Bold`, `800 ExtraBold`/`900 Black` (app only).

### Portfolio scale ✅ (sizes are identical across all 3 themes; only the family changes)

| Role | Size | Weight | Line-height | Letter-spacing | Colour |
|---|---|---|---|---|---|
| Hero headline | `60` | 700 | **112 %** (67.2) | normal | `text` |
| CTA headline | `42` | 700 | **115 %** (48.3) | normal | `on-accent` |
| Section heading (`Real reach…`, `Four clips…`, `Two videos…`) | `40` | 700 | 150 % (60) | normal | `text` |
| Stat number | `40` | 700 | 150 % (60) | normal | `text` |
| Idea card title | `22` | 700 | 150 % (33) | normal | `text` |
| Brand chip label | `20` | 700 | 150 % (30) | normal | `text` / `accent` |
| Nav handle / logo wordmark | `20` | 700 | 150 % (30) | normal | `text` |
| Hero intro | `19` | 400 | **155 %** (29.4) | normal | `muted` |
| Video card title | `16` | 700 | 150 % (24) | normal | `text` |
| Button label | `15` | 500 | 150 % (23) | normal | `on-accent` / `text` |
| Nav link | `15` | 500 | 150 % (23) | normal | `muted` |
| Idea card body | `15` | 400 | 150 % (22.5) | normal | `muted` |
| CTA email / small button | `15` | 500 | 150 % | normal | `on-accent` |
| Proof line | `14` | 500 | 150 % (21) | normal | `muted` |
| Stat label | `14` | 400 | 150 % (21) | normal | `muted` |
| `Best formats:` | `14` | 500 | 150 % | normal | `muted` |
| Eyebrow | `13` | 700 | 150 % (20) | **12 %** | `accent` |
| Video meta (2 lines) | `13` | 400 | **145 %** (18.9) | normal | `muted` |
| Engagement count | `13` | 500 | 150 % (20) | normal | `text` |
| Floating stat label | `13` | 400 | 150 % | normal | `muted` |
| Footer | `13` | 400 | 150 % (20) | normal | `muted` |
| Tag label | `13` | 500 | 150 % (20) | normal | `accent` |
| Views pill | `12` | 500 | 150 % (18) | normal | `text` |
| Video caption subtitle | `12` | 400 | 150 % (18) | normal | `muted` |
| Floating stat value | `28` | 700 | 150 % (42) | normal | `accent` |

Eyebrows are **typed in caps** in the file (`THE NUMBERS SO FAR`) *and* carry 12 % tracking — do `uppercase` + `tracking-[0.12em]` so CMS text behaves the same.

Bold headings use `font-weight: 700`; the file's headings are visually heavy because Poppins/Playfair/Space Grotesk Bold are wide — do **not** bump to 800.

---

## 5. Spacing, radii, shadows

**Spacing base unit: 2 px** ✅. Every measured value is a multiple of 2.

Observed scale: `4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 56, 64, 72, 88, 96, 120`.

| Purpose | Value |
|---|---|
| Side gutter (desktop) | 120 |
| Content max width | 1200 |
| Grid gap (4-up, 2-up) | 24 |
| Card inner padding | 24 (stat), 28 (idea), 26×16 (brand chip), 64×56 (CTA band) |
| Section vertical padding | 88 (work), 72 (numbers), 56/32 (CTA), 40/96 (hero) |
| Stack gaps | 24 (hero copy, clips), 28 (numbers, ideas), 32 (CTA), 10 (title↔meta) |

**Radius scale** (from tokens, px): `2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 36, 42, 44, 52, 999`.
Used on the page: `999` (tags, buttons, pills), `36` (CTA band, phone screen inside the small phone), `42` (hero phone screen), `44` (small phone bezel), `52` (hero phone bezel), `24` (idea cards), `22` (stat cards), `20` (brand chips, floating stat), `18` (video caption), `16` (idea number chip), `12` (nav logo mark), `13`/`11` (dynamic island), `2` (side buttons).

**Borders:** card borders are always **1.5 px INSIDE**; the ghost button is 1.5 px; the "Your brand next?" chip is 1.5 px **dashed `6 6`**; the phone rim is 1.5 px.

**Shadows:** exactly one recipe — `0 14px 36px rgba(26,20,51,.10)` — used on the 2 phones' bezel and the floating stat chip. Everything else is shadowless.
(App chrome also uses `3px 4px 0 #0f2340` and `5px 6px 0 #0f2340` hard shadows — builder only.)

**Gradients:** 2-stop linear, `accent → accent-2`, four directions (see §6.3); blob fills are `accent-2` at 35 % / 50 % opacity, clipped by the band.

---

## 6. Components

All widths below are the measured desktop values at 1440.

### 6.1 Nav ✅
```
height 107 (28 pad top/bottom, 51 tall button)
logo mark: 38×38, radius 12, bg accent, "N" 20/700 on-accent (centered)
handle: 20/700 text, gap 10 from mark
links: 15/500 muted, gap 36
CTA: primary button 155×51
```
No background, no border-bottom, no blur. On scroll: keep it plain (≈ sticky with `bg` is acceptable but not in the file).

### 6.2 Buttons — `Portfolio/Button` (2 variants) ✅

| Variant | Height | Padding | Radius | Fill | Border | Label |
|---|---|---|---|---|---|---|
| **Primary** | 48–51 (hugs) | `14px 26px` | 999 | `accent` | none | 15/500 `on-accent` |
| **Ghost** | 48–54 | `14px 26px` | 999 | `surface` | 1.5 px `border` | 15/500 `text` |

No shadow, no hover state in the file (≈ hover: primary → 92 % opacity / accent darkened 8 %; ghost → `accent-soft` fill). Focus: 2 px `accent` ring at 30 %.

App buttons (`App/Button`, builder only): 48 h, `12px 24px`, r999, **2.5 px navy border**, `3px 4px 0 navy` shadow, Public Sans 16/700 navy label — fills: Primary `#78aeea`, Secondary `#fff`, Pink `#ee7398`, Dark `#0f2340` (white label), Yellow `#ffe27a`.

### 6.3 Video tile / `Portfolio/Video Card` ✅ — the signature component

Structure (no outer card container):
```
Phone 282 × 572           ← bezel
  Screen 266 × 556        ← inset 8, radius 36, gradient + scrim
    Play circle 60        ← centered, white, with 26px navy triangle
    Views pill            ← bottom-left, inset 14/14
  Side buttons 3×40 / 3×57 / 3×74  ← x = -3 (left) and x = 282 (right), radius 2
  Dynamic island 78 × 22 ← centered, y 20, radius 11
Title     282 wide, 16/700 text          (y 582)
Meta      282 wide, 13/400, lh 145%, muted, 2 lines (y 616, h 38)
Engagement row, gap 18, 13/500 text, icons 16 stroke muted, icon↔value gap 6
```
- Bezel: `bg #0e0e12`, `border 1.5px #3a3a42`, `radius 44`, `shadow 0 14px 36px rgba(26,20,51,.10)`.
- Screen radius = bezel − 8 (36); hero phone: 52 → 42.
- Play circle is **centered** in the screen; the triangle is `#0f2340` at ~26 px, inset ~1–2 px right of center.
- **Views pill:** `surface` fill, radius 999, `6px 12px`, 12/500 `text`, e.g. `164K views`. (This is a real overlay chip, not text on the scrim.)
- **Gradients** (Figma `gradientTransform` → CSS):
  | Card | Direction | CSS |
  |---|---|---|
  | hero featured + card 1 | top-left → bottom-right | `linear-gradient(135deg, var(--accent), var(--accent-2))` |
  | card 2 | top-right → bottom-left | `linear-gradient(225deg, var(--accent-2), var(--accent))` |
  | card 3 | top → bottom | `linear-gradient(180deg, var(--accent), var(--accent-2))` |
  | card 4 | bottom-left → top-right | `linear-gradient(45deg, var(--accent-2), var(--accent))` |
  Overlay the scrim (§3.2) on top of every gradient.
- **Title = the brand/handle** (`@mayaeats`, `Birria taco taste test`, `@leobrews`, `$10 lunch in Kingston`); **meta = format + description** (`Paid ad · Spring menu launch. Tested 3 hooks; the winner ran for 4 weeks.`). Both are content-driven; reserve 2 lines of meta so cards align.
- Aspect: screen 266×556 = **0.478 (≈ 9:18.8)**; equivalent to `aspect-[266/556]`.

**Tile behaviour (product, from the app):** tapping opens the platform player; the grid is 4-up on desktop, gaps 24; phone preview is the whole card — no hover state in the file (≈ hover: scale 1.01 + stronger shadow).

### 6.4 Hero phone ✅
`Hero media` is a 440×700 stage. Phone **320×660**, radius **52**, screen **300×640** inset 10, radius **42**.
Inside: gradient → scrim → 76 px play circle with 32 px navy triangle (centered) → **caption card** at bottom-left, 16 px inset, `surface`, radius 18, padding 12/16, width hugs (185):
`Birria taco taste test` 15/500 `text` + `212K views · 9.4K saves` 12/400 `muted`, gap 2.
Side buttons 3 px wide at y 132 / 198 (left, h 46/66) and y 171.6 (right, h 86). Island 90×26 at y 24, radius 13.

**Floating stat** (overlaps the phone's left edge): 155×95, `surface`, 1.5 px `border`, radius **20**, padding 14/18, shadow, vertical gap 2:
`14.7%` 28/700 `accent` + `engagement rate` 13/400 `muted`.

### 6.5 Tag / chip — `Portfolio/Tag` ✅
| Variant | Size | Padding | Radius | Fill | Text |
|---|---|---|---|---|---|
| **Soft** | 34 h (31 in Verde) | `7px 14px` | 999 | `accent-soft` | 13/500 `accent` |
| **Solid** | 34 h | `7px 14px` | 999 | `accent` | 13/500 `on-accent` |

Used for: hero "Made for…" tag, `Best formats` tags, optional filter chips.

### 6.6 Stat card — `Portfolio/Stat` ✅
```
282 × 136 (hugs height; 126 with Playfair)
padding 24, radius 22, bg surface, border 1.5 border, NO shadow
gap 4
Number 40/700 text      e.g. 1.2M · 86.4K · 12.9K · 14.7%
Label  14/400 muted     Total views · Avg. views per video · Followers · Engagement rate (Nov)
```
4-up: `grid-cols-4 gap-6`. Numbers/labels are user-entered monthly metrics.

### 6.7 Video card meta + engagement ✅
Row of 3 groups, gap 18: `♥ 18.9K`, `⌯ 742`, `↗ 2.1K`.
Icons: 16 px, **stroke** `muted`, stroke-width ≈ 1.5 at 16 px, aligned to text cap-height; value 13/500 `text`. Use lucide `heart`, `message-circle`, `share-2`-ish (the file's share icon is an arrow-out-of-tray).

### 6.8 Brand chip (custom, no component) ✅
`surface` fill, 1.5 px `border`, radius 20, padding **16px 26px**, label **20/700 `text`**, height 65, gap 16 between chips.
Third chip = **"Your brand next?"**: transparent fill, 1.5 px **`accent` dashed 6/6**, label 20/700 `accent`. It is a link to the contact CTA.

### 6.9 Idea card — `Portfolio/Idea Card` ✅
```
588 × 146, padding 28, radius 24, bg surface, border 1.5 border, NO shadow
horizontal, gap 20
Num chip: 49–53 × 50, padding 10/14, radius 16, bg accent-soft
          "01" / "02" 20/700 accent
Text col, gap 8:
  Title 22/700 text        "The birria pull"
  Body  15/400/150% muted  2 lines max
```
Two cards, gap 24. This is the "pitch" section: specific video ideas written for the target business.

### 6.10 CTA band ✅
```
1200 × 208, radius 36, bg accent, padding 56/64, gap 48, cross-center, clips children (overflow hidden)
  Blob A 180×180, accent-2 @ 35%, absolute right-bottom (x 880, y 150)
  Blob B 320×320, accent-2 @ 50%, absolute right-top    (x 980, y -140)
  Headline 42/700/115% on-accent, width 871 ("Let's make your spring menu the most-saved post in Kingston.")
  Right col 153 wide, gap 12, right-aligned:
     Button (ghost on accent): surface bg, 1.5 border, label 15/500 text → "Book a shoot"
     Email 15/500 on-accent → hello@naveini.ca
```
The blobs are decorative circles only — no blur, no gradient, clipped by the band radius.

### 6.11 Footer ✅
`1200 × 20`, `space-between`, 13/400 `muted`:
left `© 2026 Naveini Vasikaran` · right `Made with UGC Connections` (white-label line; our app shows "Made with Creator Circle").

### 6.12 Charts — **not in the file** ≈ inferred
The Figma portfolio page contains **no charts** (grep: 0 hits). If the React template needs them, match the card language exactly:

- Card: `surface`, 1.5 px `border`, radius **22**, padding 24, no shadow (same as stat card).
- Title 15/700 `text`; optional caption 13/400 `muted`.
- Plot height 200–240; axis labels 11/500 `muted`; grid lines 1 px `border` at 60 % opacity; no axis lines.
- Series colours: primary `accent` (2 px, rounded joins, no dots), secondary `accent-2` (2 px dashed or 55 % opacity bars). Bars: radius 6 on top, width ≈ 12–16.
- Tooltip: `surface`, 1.5 px `border`, radius 12, 12/500 `text`, shadow `0 14px 36px rgba(26,20,51,.10)`.

---

## 7. Responsive behaviour ≈ inferred (no mobile frame exists)

The file only has 3 scaled *desktop* previews (720 px = 0.5×, 360 px = 0.25×) — there is **no mobile layout**. Recommended mapping that preserves the design's proportions:

| Breakpoint | Gutter | Content | Hero | Stats | Work grid | Ideas | Nav |
|---|---|---|---|---|---|---|---|
| ≥ 1280 | 120 | 1200 | 688 + 72 + 440 | 4 cols | 4 cols (282) | 2 cols | full |
| 1024–1279 | 48 | fluid | 1 col, gap 48, media 360×620 centered | 2×2 | 4 cols fluid | 2 cols | links hidden → CTA only |
| 640–1023 | 40 | fluid | 1 col, phone ~300×620 | 2×2 | **2 cols** | 1 col | logo + CTA |
| < 640 | 24 | fluid | 1 col, phone ~260×540; floating stat 130×84 | 1 col or 2 cols | 2 cols at 9:19, tighter gap 12 | 1 col, padding 20 | logo + menu icon |

Scale type with `clamp()`: headline `clamp(36px, 6vw, 60px)`, section heading `clamp(28px, 4.2vw, 40px)`, CTA `clamp(28px, 3.6vw, 42px)`. Keep the 112 %/115 % line-heights and the 12 % eyebrow tracking. Break the 4-up clip row into 2 columns ≤ 640 (9:19 tiles stay legible).

---

## 8. Builder-side variants (what the theme system must support) ✅

- **Themes:** 3 presets — Grape, Verde, Midnight (§3.1). Swapping = swapping CSS custom properties only; nothing else changes.
- **Heading font:** 3 options — Playfair Display ("Elegant serif · great for restaurants"), Poppins ("Friendly & round · works for everything"), Space Grotesk ("Techy & bold · good for gadgets").
- **Body font:** a select (default DM Sans) + **text size S / M / L** (≈ 0.92 / 1 / 1.08 scale — inferred).
- **Layout:** `Classic` (as spec'd), `Grid first` (clips before hero copy), `Big hero` (hero headline much larger, 115×105 preview tile).
- **Corners:** `Rounded` (as spec'd: 22–24), `Soft` (≈ 14), `Sharp` (≈ 6) — inferred values; only the preview chips exist in the file.
- **Colours:** editable fields for BG · SURFACE · TEXT · MUTED · ACCENT (+ 6 quick accent swatches).

For the React template, implement themes as `[data-theme="grape|verde|midnight"]` on the root with the 9 colour vars + 2 font vars; layout/corner/size as extra data attributes.

---

## 9. Implementation notes (Tailwind v4)

```css
@theme {
  --font-heading: "Poppins", ui-sans-serif, system-ui, sans-serif;
  --font-body: "Poppins", ui-sans-serif, system-ui, sans-serif;

  --color-bg: #f5f1ff;
  --color-surface: #ffffff;
  --color-ink: #1b1530;
  --color-muted: #6b6585;
  --color-accent: #7c5cfc;
  --color-accent-2: #ff8a5b;
  --color-accent-soft: #ece6ff;
  --color-line: #e4ddf7;

  --color-phone: #0e0e12;
  --color-phone-rim: #3a3a42;
  --color-phone-btn: #2a2a30;
  --color-play: #0f2340;

  --radius-chip: 20px;
  --radius-stat: 22px;
  --radius-card: 24px;
  --radius-band: 36px;
  --radius-phone: 44px;
  --radius-phone-hero: 52px;

  --shadow-float: 0 14px 36px rgb(26 20 51 / 0.10);
}

[data-theme="verde"] {
  --color-bg: #f4f6ec; --color-surface: #fff; --color-ink: #1d2a1b;
  --color-muted: #5e6a55; --color-accent: #2e7d4f; --color-accent-2: #f4a73b;
  --color-accent-soft: #e2efdd; --color-line: #dce5d2;
  --font-heading: "Playfair Display", serif; --font-body: "DM Sans", sans-serif;
}
[data-theme="midnight"] {
  --color-bg: #111219; --color-surface: #1c1e29; --color-ink: #f4f4f8;
  --color-muted: #a2a5b9; --color-accent: #ff5c8a; --color-accent-2: #6c7bff;
  --color-accent-soft: #2a2238; --color-line: #2e3142;
  --font-heading: "Space Grotesk", sans-serif; --font-body: "Inter", sans-serif;
}
```

Recipe cheat-sheet:

- Section: `px-[120px] py-[88px] max-w-[1440px] mx-auto` with an inner `mx-auto w-full max-w-[1200px]`.
- Band: `bg-surface` full-bleed wrapper, inner content 1200.
- Card: `rounded-[22px] border-[1.5px] border-line bg-surface` (no shadow).
- Eyebrow: `font-bold text-[13px] tracking-[0.12em] uppercase text-accent`.
- Headline: `font-heading font-bold text-[clamp(36px,6vw,60px)] leading-[1.12] text-ink`.
- Section heading: `text-[clamp(28px,4.2vw,40px)] leading-[1.5]`.
- Phone: `rounded-[44px] border-[1.5px] border-[#3a3a42] bg-[#0e0e12] p-2 shadow-[var(--shadow-float)]` with an inner `rounded-[36px] overflow-hidden`.
- Gradient tile: `bg-[linear-gradient(135deg,var(--color-accent),var(--color-accent-2))]` + scrim overlay `bg-[linear-gradient(180deg,transparent_45%,rgb(0_0_0/0.45))]`.

Accessibility (measured contrasts): body `muted` passes AA in all three modes (Grape 4.9:1, Verde 5.2:1, Midnight 7.6:1). Two known weak spots in the original file: the 13 px accent eyebrows on page `bg` are ~3.9:1 in Grape (4.6:1 Verde, ~5.4:1 Midnight) and white on Midnight's `accent #ff5c8a` is ~2.8:1 — keep that accent to ≥ 24 px bold (the design already does) or darken it slightly for small text.

---

## 10. Fidelity checklist

- [ ] 1200 px content column, 120 px gutters, 1440 canvas.
- [ ] Only 2 background colours per theme (page `bg` + `surface` band/cards); no gradients outside phones and the CTA blobs.
- [ ] Side/vertical rhythm from §2 (40/96 hero, 72 numbers, 88 work, 24/72 brands, 48/88 ideas).
- [ ] Cards: 1.5 px `border`, no shadow; only phone + floating stat shadowed.
- [ ] Phone bezel `#0e0e12` + `#3a3a42` rim, radius 44 (52 hero), screen inset 8 (10), island 78×22 (90×26).
- [ ] Play circle white, triangle **navy**, views pill white bottom-left 14 px inset.
- [ ] One heading + one body family per theme; 60/42/40/22/19 scale; 112 %/115 % leading on 60/42.
- [ ] Eyebrows 13/700, 12 % tracking, uppercase, `accent`.
- [ ] CTA band: accent, radius 36, two `accent-2` circles (35 %/50 %), white 42 px headline, ghost button + email.
- [ ] Footer: 2 muted 13 px lines, `space-between`.
- [ ] Theme switch = CSS variables only.

---

## 11. What was measured vs inferred

**Measured (Figma node props):** every colour, font family/size/weight/line-height/tracking, all paddings/gaps/radii/borders, all section heights and child geometry, the 3 theme modes, gradients, shadow, component variants (Button ×5, Portfolio/Button ×2, Tag ×2), builder palettes and font options.

**Inferred / not in the file:** mobile + tablet layouts (no mobile frame exists), hover/focus/active states (none defined), chart styling (no charts exist), `Soft`/`Sharp` corner values, text-size S/M/L factors, `Grid first`/`Big hero` concretisations beyond their preview thumbnails, and real video stills (the design uses gradients as placeholders by intent).

---

## 12. Reference screenshots (`public/figma-ref/`)

| File | What |
|---|---|
| `portfolio-desktop-grape@1x.png` | Full page, Grape, 1440 × 3336 |
| `portfolio-desktop-verde@1x.png` | Full page, Verde, 1440 × 3271 |
| `portfolio-desktop-midnight-720.png` | Full page, Midnight (360 px verify shot of the 720 frame) |
| `themes-side-by-side@1x.png` | The Figma section with all 3 themes at once |
| `portfolio-desktop-grape-720.png` | Grape verify shot (720 wide, half scale) |
| `portfolio-desktop-verde-720.png` | Verde preview tile (360 px) |
| `portfolio-desktop-verde-1440-preview.png` | Verde at 1440 inside the "Publish & share" page |
| `hero-grape@2x.png` | Hero crop at 2× (type + phone detail) |
| `video-card@2x.png` | `Portfolio/Video Card` master at 2× |
| `stat-card@2x.png` | `Portfolio/Stat` at 2× |
| `analytics-1440.png` | `04 — Monthly TikTok analytics` (app chrome, neobrutalist) |

Re-extract tokens any time: `figma-cli extract out.md`; re-export frames: `figma-cli export node 5:16 -s 1 -o out.png`.
