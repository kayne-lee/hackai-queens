# Plan — "Find connections for potential leads for content creators"

## 0. Locked decisions

| Decision | Choice |
|---|---|
| Stack | T3: Next.js App Router + TypeScript + tRPC + Tailwind + NextAuth |
| Auth | Simple username + password (NextAuth Credentials provider, JWT session, hashed passwords) |
| DB | Prisma ORM on local SQLite (`db.sqlite`), migrations via `prisma migrate dev` |
| Runtime | **Single long-running local process** (not Vercel serverless) |
| AI / scraping orchestration | Embedded `@opencode/sdk` host (spawns agent sessions at runtime) |
| Live scraping | Instagram **and** TikTok via browser tool; websites via Playwright; PDFs/images via parsing + vision |
| UI | LiquiKit (liquid glass), light theme, exact 5-color palette (§1.6) |
| Delivery | Agent orchestrates parallel subagents on git worktrees → PRs → main agent merges |
| Scope | Hackathon demo, runs locally |

**Core implication:** because we embed `@opencode/sdk` (in-process, no HTTP listener) and scrape live with a real browser, this is a persistent-process app. Local SQLite and the user's real logged-in Chrome are fine locally — that's the demo target.

---

## 1. Product requirements (faithful to README)

This section is the source of truth. Each item is tagged `[Req N.M]` and referenced by the delivery topology in §4 so nothing is lost.

### 1.1 Three core capabilities

**Capability 1 — Warm intros via mutual connections.** `[Req 1]`
Instead of cold outreach (which wastes time and gets "we're not hiring UGC creators"), use existing connections for warm intros:
- Find **mutual connections** — people the creator follows **and** who follow them back.
- Ask those mutuals to make a warm intro to **their** brand deal(s).
- The product surfaces "your mutual @x has worked with Business Y" so the creator reaches out through the mutual, not cold.

**Capability 2 — Local businesses + their UGC creators.** `[Req 2]`
- Find local creators / local businesses and identify **ongoing** (current/active/past) brand deals.
- Use that to create introductions to similar people in the local community, leading to a warm intro to a local business.

**Capability 3 — Business-side matching.** `[Req 3]`
A business can post a portfolio and be matched with creators to hire:
1. Business pastes their Instagram/TikTok handle (probably Instagram).
2. Platform pulls up their Instagram **and** website, and gathers:
   - what type of content they already have,
   - whether they've done partnerships with creators before.
3. From those details, it searches for creators in the **local vicinity** matching the type of creator the business is looking for.
4. **While discovery runs**, start asking the business questions to understand what they're looking for: what type of business they are; whether they already know what type of creator they want.
5. **On-platform creators match first**, before out-of-platform discovery.

### 1.2 Onboarding — Influencer

1. **Upload portfolio** `[Req 4]` — a link to a website, a PDF, or a picture that contains their general portfolio, their brand, and the kinds of videos they've already done.
2. **Questionnaire** `[Req 5]`:
   - Social media handle.
   - Introduction — who you are, hobbies, what kind of content you make (README suggests "whisperflow" for this).
   - View count.
   - Follower count.

### 1.3 Onboarding — Business

1. **Upload URL** `[Req 6]` — Instagram, TikTok, website, Google Maps, etc.
2. **Questionnaire** `[Req 7]` — who you are, what kind of creators you're looking for.
3. **Logistics (maybe)** `[Req 8]` — budget, how much they'll pay, etc.

### 1.4 UGC Dynamic Portfolio (full spec) `[Req 9]`

When reaching out to a business (warm **or** cold), generate a **customized, targeted UGC-style portfolio** meant for that business to see:

- **"Targeted"** = the example videos shown **relate to the business**, so the business better grasps what the creator does.
- **Pre-made templates** exist; in each one the creator can **add/remove sections** they like/dislike (LinkedIn-style sectioning).
- Creator can set **background and foreground colors**; there are **auto-chosen color palettes** available.
- Creator can **swap out videos** within sections.
- The generated **link is short and includes the creator's name** (e.g. `/{creator-name}/{short-slug}`).

### 1.5 Scraping requirements (exact, per platform) `[Req 10]`

- **Instagram** — use the browser tool that connects to the **local running browser**.
- **TikTok** — use the browser tool; view their **post descriptions**.
- **Website** — Playwright **headless with rendering**. Do **not** extract and read raw HTML; instead read the **HTML text content**, and include pictures/images in context.
- **PDF / picture** — look at the **links, pictures, and text**.

All scraping and LLM inputs/outputs go through the **OpenCode SDK**.

### 1.6 Frontend style `[Req 11]`

- Liquid glass via `npx shadcn@latest add https://liquikit.dev/r/all.json` (LiquiKit; reference UI: `apps/lumen`).
- **Light theme**, using this exact palette:

```json
{
  "cool_sky":    { "DEFAULT": "#5aa9e6", "100": "#082338", "200": "#114770", "300": "#196aa8", "400": "#238dde", "500": "#5aa9e6", "600": "#7cbbeb", "700": "#9cccf0", "800": "#bdddf5", "900": "#deeefa" },
  "sky_blue":    { "DEFAULT": "#7fc8f8", "100": "#042d48", "200": "#08598f", "300": "#0b86d7", "400": "#39aaf5", "500": "#7fc8f8", "600": "#9ad4fa", "700": "#b3defb", "800": "#cde9fc", "900": "#e6f4fe" },
  "bright_snow": { "DEFAULT": "#f9f9f9", "100": "#323232", "200": "#646464", "300": "#969696", "400": "#c8c8c8", "500": "#f9f9f9", "600": "#fbfbfb", "700": "#fcfcfc", "800": "#fdfdfd", "900": "#fefefe" },
  "royal_gold":  { "DEFAULT": "#ffe45e", "100": "#453a00", "200": "#8b7400", "300": "#d0ad00", "400": "#ffd816", "500": "#ffe45e", "600": "#ffe97c", "700": "#ffef9d", "800": "#fff4be", "900": "#fffade" },
  "rose_kiss":   { "DEFAULT": "#ff6392", "100": "#460015", "200": "#8d002a", "300": "#d3003f", "400": "#ff1b5f", "500": "#ff6392", "600": "#ff81a6", "700": "#ffa0bd", "800": "#ffc0d3", "900": "#ffdfe9" }
}
```

These map to Tailwind/CSS variables in `globals.css` (shadcn-style `--primary`, `--accent`, etc.) with the light theme.

---

## 2. Architecture

```
┌────────────────────────── Next.js (T3, long-running process) ──────────────────────────┐
│  App Router UI (LiquiKit, light theme)                                                 │
│  tRPC routers: creator · business · match · portfolio · connection · job · auth        │
│  Prisma (SQLite, WAL)                                                                  │
│                                                                                        │
│  instrumentation.ts (runs once at startup)                                             │
│   ├─ OpenCode SDK host (globalThis singleton, guarded against HMR re-init)             │
│   └─ Job poller (in-process, picks up pending Job rows)                                │
│                                                                                        │
│  Job worker (runs on poll)                                                             │
│   ├─ ScraperService (interface)  — implements Req 10                                    │
│   │    ├─ instagram(handle)   → OpenCode agent + browse MCP (local running browser)    │
│   │    ├─ tiktok(handle)      → OpenCode agent + browse MCP (post descriptions)        │
│   │    ├─ website(url)        → Playwright headless: rendered text content + images    │
│   │    └─ file(pdf|image)     → links, pictures, text (vision)                         │
│   └─ LLM calls (business summary, niche, match score, follow-ups) via OpenCode sessions│
└────────────────────────────────────────────────────────────────────────────────────────┘
```

The `ScraperService` interface and `Job` shape are defined in **Wave 0** so downstream slices depend on the contract, not on each other — this is what makes the parallel worktrees mergeable.

---

## 3. Data model (schema-first, frozen before parallelization)

```
User              id, username(unique), passwordHash, email?, name, role(creator|business)
CreatorProfile    userId, handle_ig, handle_tiktok, bio, niche[](json), city, lat, lng,
                  followerCount, avgViews, introAudioUrl
PortfolioItem     id, creatorId, type(video|image|pdf|link), url, title, tags[](json)
BusinessProfile   userId, name, igHandle, tiktokHandle, websiteUrl, mapsUrl,
                  category, city, lat, lng, budgetMin, budgetMax, summary(ai, json)
BusinessAnswer    businessId, question, answer
Connection        creatorId, otherHandle, platform, isMutual
KnownDeal         businessHandle, creatorHandle, platform, postUrl, seenAt
Match             id, businessId, creatorId, score, reason, status(suggested|contacted|accepted|declined)
DynamicPortfolio  id, creatorId, businessId?, slug, templateId, theme(json), sections(json)
Job               id, type, payload(json), status(pending|running|done|failed), result(json), error
```

The **full schema lands once in Wave 0** with a single migration. During the parallel waves, slices are **forbidden from editing `schema.prisma`** (any schema change goes through the main agent, who re-runs the migration). Arrays/nested data stored as Prisma `Json` (SQLite has no native arrays).

---

## 4. Delivery topology (subagents + git worktrees)

One worktree per unit, branched off `main` after foundation. Each subagent runs typechecks (`tsc --noEmit`) and `prisma generate`, **not** builds. PRs merged by the main agent. Each unit lists the `[Req]` it satisfies.

**Wave 0 — Foundation (main agent, sequential, lands on `main` first)**
- Scaffold T3, LiquiKit + light-theme CSS vars from the §1.6 palette, base layout, nav, **username/password auth + role selection at signup**.
- Full Prisma schema + first migration + seed script (fake creators/businesses — the demo fallback).
- **Spike A:** confirm `@opencode/sdk` initializes under `next dev`/`next start` (Node vs Bun), expose singleton, run one hello-world agent session from a tRPC procedure.
- **Spike B:** Playwright headless website scrape returns rendered **text content + images** (not raw HTML); PDF/image parse returns links/text/vision.
- `ScraperService` interface + `Job` table + in-process poller skeleton + `instrumentation.ts`.
- `.env.example`, README setup section.

**Wave 1 — parallel subagents, one worktree each (merge into `main`)**

| Worktree | Covers | Deliverable (full detail) |
|---|---|---|
| `wt/creator-onboarding` | Req 4, 5 | `CreatorProfile`/`PortfolioItem` tRPC router + multi-step form: **portfolio upload** (website link / PDF / picture → `PortfolioItem`), then **questionnaire**: social handle, introduction (who you are, hobbies, content type — "whisperflow" field stubbed as text), **view count**, **follower count**, city/location |
| `wt/business-onboarding` | Req 6, 7, 8 | `BusinessProfile`/`BusinessAnswer` router + form: **URL upload** (IG / TikTok / website / Google Maps), **questionnaire** (who you are, what creators you're looking for), optional **logistics** (budget, pay). Enqueues the discovery `Job` that kicks off Capability 3 |
| `wt/scrapers` | Req 10 | Implement `ScraperService`: **Instagram** via OpenCode agent + browse MCP against the local running browser; **TikTok** via browse MCP reading post descriptions; **website** via Playwright headless (rendered text content + images, not raw HTML); **PDF/picture** extracting links, pictures, text. Each adapter has a **degraded-mode** return (no data → prompt for manual entry) |
| `wt/dynamic-portfolio` | Req 9 | Self-contained: **2–3 pre-made templates**; **sections as JSON** with add/remove/reorder (LinkedIn-style); **theme editor** with auto-chosen **preset palettes** + custom **background/foreground colors**; **swap videos** in sections; public page at `/{creator-name}/{short-slug}` (short link includes creator's name) |

**Wave 2 — parallel subagents (after Wave 1 merged)**

| Worktree | Covers | Deliverable (full detail) |
|---|---|---|
| `wt/matching` | Req 3 | Capability 3 end-to-end: business pastes IG/TikTok handle → scrape IG + website → gather **existing content type** + **past creator partnerships** → AI summary into `BusinessProfile.summary`. **While discovery runs**, a chat-style UI asks follow-up questions (business type, what creator they want) → `BusinessAnswer`. Match scoring: **on-platform creators first**, then local vicinity + type match, scored by niche fit/content style/budget, each `Match` with a `reason`. Business dashboard shows ranked + explained matches |
| `wt/warm-intros` | Req 1, 2 | `Connection` import (mutuals = follow + follow-back); `KnownDeal` collection from scraped posts (tagged creators, `#ad`/`#partner`, collabs — current/active/past); join to surface "your mutual @x worked with Business Y" → **drafted intro message** the creator copies and sends themselves |

**Wave 3 — integration (main agent)**
- Wire everything end-to-end, full demo seed, empty/loading/error states, mobile pass, demo script.

---

## 5. Risks & how I'm de-risking them

1. **`@opencode/sdk` under Node vs Bun.** Docs show `bun add`. If it won't run under Node's `next dev`, we run Next under Bun or split the SDK into a sidecar. **Mitigation:** Spike A is the first thing after scaffold; the answer dictates the dev command, so we find out before any feature is built on top.
2. **Live IG/TikTok scraping is brittle** (login walls, bot detection, layout drift). It runs against the **user's real logged-in Chrome** via browse MCP, which is far more viable than headless — but still fragile. **Mitigation:** every scraper has a degraded mode that falls back to manual input or seed data, so the demo never dead-ends mid-pitch.
3. **SDK singleton vs HMR.** Next.js dev re-imports modules. **Mitigation:** `globalThis` singleton guard (same pattern as the Prisma client).
4. **SQLite concurrent writes** from the poller + request handlers. **Mitigation:** WAL mode, single job-writer, small transaction scope.
5. **Schema merge conflicts across worktrees.** **Mitigation:** schema-frozen-after-Wave-0 rule above.

---

## 6. Assumptions I'm defaulting (override any)

- **Auth:** simple username + password — NextAuth Credentials provider, JWT session strategy, argon2/bcrypt-hashed passwords, role chosen at signup. No email verification for the demo.
- **Contact mechanism:** v1 = copied drafted message + share link (no in-app messaging).
- **Payments:** none for the demo (no Stripe).
- **Voice intro ("whisperflow"):** stubbed — transcribed text field placeholder, real recording later.
- **No `npm run build`** during development; gate on `tsc --noEmit` + `prisma generate` + type-safe Zod on all tRPC inputs.

---

## 7. Remaining open questions (non-blocking, can decide later)

- Are there two human devs to keep in the loop, or is this fully agent-driven (with you reviewing PRs)?
- Do you have Instagram/TikTok accounts already logged in on the local Chrome I'd scrape with? (Affects whether live scrape works out of the box or we lean on seed data.)
