<p align="center"><img src="public/brand/horizontal.svg" alt="Creator Circle" width="420"></p>

# Creator Circle

**Turn your circle into brand deals.** Find connections for potential leads for content creators.

As a content creator you often profit or monetize through brand deals. To find specific brands you have to research local businesses with a cold outreach for a potential opportunity. The problem is that a lot of time and energy is used for this discovery process and often leads to response saying that they don't hire UGC Creators.

## Solution

### 1. Finding mutual connections (people you follow and they follow you back) and ask them to make a warm intro for you to their brand deal(s)

Instead of constantly researching and cold contacting local businesses, where it costs a lot of time and energy and can often lead to "We're not hiring UGC creators", we will use exisitng connections and utilize these connections as a warm introduction to local businesses that have shown to hire UGC creators.

### 2. Finding local businesses and their current/active/past UGC creators that they can reach out to for an introduction

Finding local creators / local businesses and identify ongoing brand deals. By finding this we can create introductions to similar people in local communities and potentially lead to a warm introduction to a local business for business deals.

### 3. Businesses can post a portfolio and match their business with prospects (UGC Creators) that they can hire.

A business can come onto the platform and paste in their instagram/tiktok handle (probably instagram); The platform will then pull up their instagram and website and try to gather information from them such as what type of content they already have and whether they've done any partnerships with creators beforehand. From the details it gathers from this it will then search for creators that are in the local vicinity and match the type of creator the business is looking for. While the "discovery" phase is running we should start asking the business questions to better understand what they are looking for like what type of business they are; if they already know what type of creator they are looking for. If there are already creators on the platform it should match those first.

## Onboarding (Influencers)

1. Upload portfolio
   - It could be a link to a website, pdf, or picture that has information about their general portfolio, brand, and what kinds of videos they've already done
2. Questionnaire
   - Social media handle
   - Introduction (who you are, hobbies, what kind of content do you make, etc) (Maybe whisperflow)
   - View count, follower count

## Onboarding (Businesses)

1. Upload URL (IG, Tiktok, website, google maps, etc)
2. Questionnaire (who you are, what kind of creators are you looking for)
3. Maybe logistics (budget, how much you'll pay, etc)`

## UGC Dynamic Portfolio

When either reaching out to businesses through a warm or cold outreach, the platform should make the creator a customized and targetted UGC style portfolio that is meant for the business to see. The "targetted" here means that the videos that are shown as examples somehow relate to the business and help them better grasp what the influencer does. there should be already made tempaltes for these UGC portfolios that the creator can use and in each one they should be able to add and remove sections they like/dislike kind of like how linkedin works with their sectioning; they should be able to set background and foreground colours and there should be chosen colour pallettes automatically. They should be able to also change out videos if they decide to and the link it generates should be with their name and short.

## Frontend style

We are going to use liquid glass using this component `npx shadcn@latest add https://liquikit.dev/r/all.json`.
here's an example UI built using this component library https://github.com/aggarwal-h/liquikit/tree/main/apps/lumen
and here are the docs for it: https://liquikit.dev/docs

We are going for a light theme with the colours
{ 'cool_sky': { DEFAULT: '#5aa9e6', 100: '#082338', 200: '#114770', 300: '#196aa8', 400: '#238dde', 500: '#5aa9e6', 600: '#7cbbeb', 700: '#9cccf0', 800: '#bdddf5', 900: '#deeefa' }, 'sky_blue': { DEFAULT: '#7fc8f8', 100: '#042d48', 200: '#08598f', 300: '#0b86d7', 400: '#39aaf5', 500: '#7fc8f8', 600: '#9ad4fa', 700: '#b3defb', 800: '#cde9fc', 900: '#e6f4fe' }, 'bright_snow': { DEFAULT: '#f9f9f9', 100: '#323232', 200: '#646464', 300: '#969696', 400: '#c8c8c8', 500: '#f9f9f9', 600: '#fbfbfb', 700: '#fcfcfc', 800: '#fdfdfd', 900: '#fefefe' }, 'royal_gold': { DEFAULT: '#ffe45e', 100: '#453a00', 200: '#8b7400', 300: '#d0ad00', 400: '#ffd816', 500: '#ffe45e', 600: '#ffe97c', 700: '#ffef9d', 800: '#fff4be', 900: '#fffade' }, 'rose_kiss': { DEFAULT: '#ff6392', 100: '#460015', 200: '#8d002a', 300: '#d3003f', 400: '#ff1b5f', 500: '#ff6392', 600: '#ff81a6', 700: '#ffa0bd', 800: '#ffc0d3', 900: '#ffdfe9' } }

## Technical implementation details

### Base technology

We are using nextjs for frontend and backend and we are planning to have.

### Database

We are going to use prisma and sqlite as our main database; the migrations should all be handled through prisma and make sure that it is type safe and no weird type and errors are going to happen.

### Opencode SDK

For scraping instagram, tiktok and gathering general information as well as any LLM inputs/outputs we'd like to use OPENCODE SDK to interact.
https://opencode.ai/docs/build/sdk/

### Scraping instagram

For scraping instagram, you can use the instagram website and just look up using the browser tool that you have that connects to the local browser running

### Scraping Tiktok

I would also like this to use the browser tool to scrape, you can view their post description.

### Scraping a website

It should be using playwright headless with rendering to be able to read the content. do not read extract the HTML and read it; instead go with html text content and if there are pictures and stuff i need you to put it in your context.

### Scraping a pdf/picture

For scraping a pdf please look at the links, pictures, and text.

# WHAT YOU HAVE TO DO MR. CLAUDE

We are planning to roll this out in stages; we'd like to use subagents to make this happen. do not run excessive npm run build, instead run typechecks.
For the stages i want you to split the tasks up in places that can run in subagents parallel and another agent pull everything togehter; please use git functionalities to work on different git worktrees separately and then make pull requests and the main subagent will mix everything together.

We believe there are still gaps in what we're trying to build; so please ask as many quesitons as you want to clarify

---

## Development (local)

### Requirements
- **Node.js 22+** and **pnpm 10+** (for Prisma, tsx, typecheck)
- **Bun 1.3+** — **required**. The OpenCode SDK (`@opencode/sdk`) uses `await using`
  and only parses under Bun, so the app runs with `bun --bun next dev|start`.
- A Chromium-family browser with the OpenCode `browse` tool available and logged
  into Instagram / TikTok (for live scraping). Without it, scrapers degrade to
  manual entry / seed data.

### Setup
```bash
cp .env.example .env          # fill AUTH_SECRET; DATABASE_URL defaults to a local SQLite file
pnpm install
pnpm prisma migrate dev       # apply migrations
pnpm db:seed                  # seeds demo data AND live-scrapes @naveiniv / @naveini
pnpm dev                      # runs `bun --bun next dev --turbo`
```

### LLM provider (OpenCode SDK)
Scraping and AI features call the embedded OpenCode SDK, which needs an
OpenAI-compatible model provider. Put these in `.env`:

```bash
EXTRACTOR_BASE_URL="..."   # OpenAI-compatible base URL
EXTRACTOR_API_KEY="..."    # an OpenCode API key
EXTRACTOR_MODEL="..."      # model id, e.g. deepseek-v4.1-flash
```

The project `opencode.json` registers these as the `extractor` provider (using
`@opencode/ai/providers/openai-compatible`) and sets it as the default model, so
the SDK automatically uses it. The key must be valid — an expired key makes
scraping/AI degrade to manual entry. Create/replace keys at
<https://opencode.ai/console/account#api-keys>.

### Demo accounts
| Role     | Username | Password  |
|----------|----------|-----------|
| Creator  | `demo`   | `demo1234` |
| Business | `brand`  | `demo1234` |

### Scripts
| Command | What it does |
|---|---|
| `pnpm dev` | Next.js dev server under Bun (needed for the OpenCode SDK) |
| `pnpm start` | Production server under Bun |
| `pnpm typecheck` | `tsc --noEmit` — the gate we use instead of `next build` |
| `pnpm db:seed` | Reset demo data |
| `pnpm db:reset` | Reset DB + re-run migrations + seed |
| `pnpm prisma studio` | Inspect the SQLite DB |

### Architecture notes
- Single long-running process: Next.js (T3: App Router + tRPC + NextAuth +
  Prisma/SQLite) + an in-process job worker started by `src/instrumentation.ts`.
- The embedded `@opencode/sdk` host lives in `src/server/opencode/client.ts`
  (process-wide singleton). Scraping and LLM calls go through
  `runAgentPrompt(...)`.
- `src/server/scrape/` defines the `ScraperService` contract (Instagram/TikTok
  via the browser tool, websites via Playwright, PDFs/images via parsing) and
  degrades gracefully when a live scrape fails.
- Schema is frozen after the foundation wave (`prisma/schema.prisma`). Feature
  slices add routers/UI, not schema changes.
