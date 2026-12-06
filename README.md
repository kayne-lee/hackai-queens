<p align="center"><img src="public/brand/horizontal.svg" alt="Creator Circle" width="460"></p>

<h1 align="center">Creator Circle</h1>

<p align="center"><strong>Turn your circle into brand deals.</strong><br>
Warm intros beat cold outreach — find the local brands that already work with creators.</p>

<h3 align="center">👉 <a href="https://creatorcircle.space">Try it live at creatorcircle.space</a></h3>

<p align="center">
  <a href="https://creatorcircle.space"><img alt="Live demo" src="https://img.shields.io/badge/live-creatorcircle.space-ff6392?style=for-the-badge"></a>
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-SQLite-2d3748?style=for-the-badge&logo=prisma">
</p>

---

## The problem

Content creators make money through brand deals, but finding them means researching
local businesses and cold-emailing strangers. It burns hours, and most replies are
some version of _"we don't hire UGC creators."_

## The solution

Creator Circle is a **creators-only** platform. Brands never sign up — we discover them
from public data and show you the ones that already pay creators, along with the
shortest path to each one.

There are three ways in:

|     | Path                       | What it does                                                                                                                                                                         |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🤝  | **Warm intros**            | Finds people you already follow (and who follow you back) who have made content for a local brand, then writes a personal DM asking for an intro.                                    |
| 📍  | **Local brands**           | Maps independent cafés, dessert spots and restaurants in your city and checks which ones already work with UGC creators — Instagram collabs, TikToks naming them, paid partnerships. |
| ✉️  | **Cold pitches, but warm** | For a spot with no mutual, we find their email or phone and draft a pitch plus follow-up for you to send yourself.                                                                   |

## What you get

- **A dashboard built around landing a deal** — warm intros, local brands and your
  pitches in one place, with a nudge when a follow-up is due.
- **Agent-written intros and pitches** — an agent reads the person's videos, the brand's
  website and socials, your own niche and brand plan, then drafts something that sounds
  like you. Nothing sends without you.
- **Tailored portfolios** — pick a brand and get a portfolio page built from the clips
  that fit it, in one of three templates with real palettes and fonts.
- **Tracked links** — every pitch carries a short link that tells you when the brand
  actually opened it, without being creepy about it.
- **A Personal Brand Plan** — a short coaching chat that turns your niche, community and
  goals into a plan you can point at, shown on your public portfolio.

## How it works

```text
TikTok handle ─▶ profile + latest 100 videos ─▶ your portfolio
                                                  │
     your followers ∩ creators who worked         │
     with local brands ─▶ warm intro drafts       │
                                                  ▼
     local businesses (public data) ─▶ UGC check ─▶ contact ─▶ pitch ─▶ tracked link
```

1. **Connect TikTok.** We read your profile and import your latest videos as portfolio
   items (or you can add everything by hand).
2. **We map your city.** Independent food spots come from OpenStreetMap; chains and
   institutional kitchens are dropped.
3. **We check who they work with.** Instagram collab posts, TikToks naming the business
   and paid-partnership flags — then an LLM pass keeps only real creators.
4. **We connect the dots.** Your followers who made content for those brands become
   warm-intro candidates, ranked by how well they fit you.
5. **You send.** Intros, pitches and follow-ups are drafted for you to copy, call or
   text. No automated DMs, ever.

## Supported today

- **Cities:** Kingston, ON and downtown Toronto (more cities can be added in
  `src/server/discovery/cities.ts`).
- **Categories:** cafés, dessert spots and restaurants.
- **Platform:** TikTok for creators; Instagram + TikTok for brand research.

## Tech stack

- **Next.js 15** App Router, **React 19**, **TypeScript** strict
- **tRPC v11** + TanStack Query, **NextAuth v5** (username/password, JWT sessions)
- **Prisma 6** on SQLite, with additive migrations
- **Tailwind CSS v4** and a hand-rolled flat neobrutalist design system
- **Bun** runtime (required — the embedded OpenCode SDK uses `await using`)
- **OpenCode SDK** for agent work, **Playwright** for website scraping,
  **ScrapeCreators** for TikTok/Instagram data

## Run it locally

### Requirements

- **Node.js 22+** and **pnpm 10+** (Prisma, typecheck, tooling)
- **Bun 1.3+** — required to run the app (`bun --bun next dev`)
- Optional: a Chromium browser for the website scraper, and the OpenCode `browse` tool
  logged into TikTok/Instagram for live social scrapes

### Setup

```bash
cp .env.example .env        # fill in AUTH_SECRET; DATABASE_URL defaults to local SQLite
pnpm install
pnpm prisma migrate dev     # create the database
pnpm db:seed                # loads the committed @naveini snapshot + local-business data (offline)
pnpm dev                    # http://localhost:3000
```

The seed is fully offline: it loads creator, follower and local-business snapshots from
`prisma/data/`, so no credits or network are needed.

**Demo login:** `naveini` / `demo1234`

### Environment

| Variable                                                       | Purpose                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `AUTH_SECRET`                                                  | NextAuth secret (required)                                                                             |
| `DATABASE_URL`                                                 | SQLite path, defaults to `file:./db.sqlite`                                                            |
| `EXTRACTOR_BASE_URL` / `EXTRACTOR_API_KEY` / `EXTRACTOR_MODEL` | OpenAI-compatible model provider used by the embedded agent (optional; AI features degrade without it) |
| `SCRAPECREATORS_API_KEY`                                       | TikTok/Instagram data for imports and brand checks (optional; discovery still saves businesses)        |
| `SITE_URL`                                                     | Public origin for absolute share/canonical URLs                                                        |
| `CHROME_PATH`                                                  | Browser binary for the website scraper                                                                 |

Without the optional keys the app still runs — agents fall back to templates and
unchecked businesses are simply not recommended.

### Scripts

| Command                                    | What it does                                                    |
| ------------------------------------------ | --------------------------------------------------------------- |
| `pnpm dev`                                 | Dev server (Next.js under Bun)                                  |
| `pnpm start`                               | Production server under Bun                                     |
| `pnpm typecheck`                           | `tsc --noEmit` — the gate                                       |
| `pnpm lint`                                | ESLint                                                          |
| `pnpm db:seed`                             | Seed the local database from committed snapshots                |
| `pnpm db:reset`                            | Reset migrations and re-seed                                    |
| `pnpm prisma studio`                       | Browse the SQLite database                                      |
| `pnpm discover:local [city]`               | Discover and check local businesses, then write a snapshot      |
| `pnpm sync:followers <username>`           | Import a creator's TikTok followers and find warm-intro matches |
| `bun scripts/creator-snapshot.ts [handle]` | Refresh the seed creator snapshot                               |
| `bun scripts/landing-media.ts`             | Refresh the landing page's real TikTok covers                   |

## Project structure

```text
prisma/                 schema, migrations, snapshots, seed
src/app/                App Router pages and API routes
src/components/         ui primitives, onboarding, creator, portfolio, landing
src/server/api/routers/ tRPC: auth, creator, portfolio, connection, pitch
src/server/discovery/   local business discovery + UGC checks
src/server/pitches/     contact lookup, drafting, tracked links, portfolios
src/server/opencode/    embedded agent host (Bun-only)
src/server/jobs/        DB-backed job queue + in-process worker
```

## Deployment

The app ships as a Docker image (Bun runtime, Chromium included) with a persistent SQLite
volume:

```bash
docker compose up -d --build   # serves http://localhost:5002
```

`docker/entrypoint.sh` seeds the database on first boot, applies migrations on every boot,
and keeps data on the `creatorcircle_data` volume. In production it is fronted by a
Cloudflare Tunnel at <https://creatorcircle.space>.

## Notes

- Logins, scraping and LLM calls are the only third-party touchpoints; every feature
  degrades gracefully to manual entry or templates.
- The interface is light-theme only, on purpose.
- This is a hackathon project, but it runs like a product.

---
