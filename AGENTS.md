# AGENTS.md

> **READ THIS FIRST, AND KEEP IT UPDATED.**
> This file is the project's memory for coding agents. Whenever you discover a
> quirk, change the architecture, add a command, or fix a non-obvious bug,
> **update this file in the same change**. Append to the Changelog at the bottom.
> If something here contradicts the code, the code wins — then fix this file.
>
> Last updated: 2026-12-06

---

## 1. What this project is

A **creators-only** platform for landing local brand deals. Creators find warm
intros through mutuals, discover local brands that already work with UGC
creators, and build UGC portfolios to pitch them. **Businesses do not use the
platform** (no business accounts since 2026-12-05); brands are off-platform
`LocalBusiness` rows discovered from public data.

Read `README.md` (public-facing overview, live link first) and `plan-2.md`
(staged plan) for intent.

## 2. TL;DR quickstart

```bash
pnpm install
pnpm prisma migrate dev
pnpm db:seed        # seeds only @naveini from a committed snapshot (no scraping)
pnpm dev            # = `bun --bun next dev --turbo`
pnpm typecheck      # the gate — do NOT run `next build` during development
```

Seed login (password `demo1234`): `naveini`. It is the only seeded creator/user;
no demo creators or fake brand deals are created. Real OSM local businesses
still load from the committed `prisma/data/local-businesses.*.json` snapshots.

## 3. NON-NEGOTIABLE: the app must run under Bun

- `@opencode/sdk` ships `await using` syntax. **Node 22 throws `SyntaxError:
  Unexpected identifier '_'`** when importing it. Bun parses it fine.
- Therefore `pnpm dev` / `pnpm start` run `bun --bun next ...`. Next.js itself
  runs correctly under Bun (verified HTTP 200).
- **Anything that imports the scraper or OpenCode client must run under Bun.**
  That is why `db:seed` is `bun prisma/seed.ts`, not `tsx`.
- Node is still fine for `tsc`, `prisma`, and other tooling.
- The SDK is in `serverExternalPackages` (next.config.js) so Next doesn't
  bundle/transpile it.

## 4. Repo map

```
PLATFORM.md            # plain-language description of every feature (no
                       # internals); keep it in sync with UI changes
prisma/
  schema.prisma        # single source of truth; additive migrations only
  migrations/          # never edit an applied migration
  seed.ts              # runs under Bun; imports the real scraper
src/
  app/                 # App Router routes (see §13)
  components/
    ui/                # design-system primitives: Card, BrutalButton, Badge,
                       # SectionHeading, field.ts, loaders.tsx (flat neobrutalist)
    onboarding/        # shared multi-step wizard shell (progress, nav, validation)
    creator/ portfolio/ landing/  # feature client components
  lib/
    json.ts            # zod schemas + JSON string parse helpers (SQLite has no Json)
    utils.ts           # cn() (clsx + tailwind-merge)
  server/
    api/routers/       # tRPC: auth, creator, portfolio, connection
    api/root.ts        # wire routers here
    auth/              # username/password (scrypt) + NextAuth credentials config
    agents/            # developer-authored agent prompts (brand-plan.md + loader)
    opencode/client.ts # embedded OpenCode host + runAgentPrompt (Bun-only)
    scrape/            # ScraperService: IG/TikTok agent, Playwright website, PDF/image
    discovery/         # off-platform local businesses + UGC checks (see §9b)
    cache.ts           # DB-backed ScrapeCache for third-party API responses
    jobs/              # DB-backed Job queue + in-process worker
    db.ts              # Prisma singleton
  instrumentation.ts   # starts the job worker once at boot
  styles/globals.css   # theme + exact 5-color palette (Tailwind v4 @theme)
public/brand/           # Creator Circle logo SVGs, intro.html, loaders/ (CSS + guide)
opencode.json          # custom provider "extractor" using EXTRACTOR_* env vars
```

## 5. Stack

- Next.js 15 App Router, React 19, TypeScript strict
- tRPC v11 + superjson, TanStack Query
- NextAuth v5 (beta) with Credentials provider
- Prisma 6 + local SQLite (`prisma/db.sqlite`)
- Tailwind CSS v4 (`@theme` in globals.css, no tailwind.config.js)
- Flat neobrutalist UI (own primitives in `src/components/ui/`) + CSS loaders
- `@opencode/sdk` embedded host (Bun)
- `playwright-core` website scraping (system Chromium)

## 6. Auth quirks

- Username + password only. Passwords hashed with **Node `crypto.scrypt`**
  (`src/server/auth/password.ts`, format `scrypt:<salt>:<hash>`). No bcrypt dep.
- NextAuth **Credentials provider + JWT session** (`session: { strategy: "jwt" }`).
  PrismaAdapter is still installed but sessions are JWT.
- **A JWT can outlive its user** (re-seed, or pulling the shared DB, recreates
  users). The `jwt` callback checks the user + creator profile still exist and
  returns `null` (signs that browser out) when they don't. Before this, a stale
  cookie made every query fail with `Creator profile not found`. Seeded demo
  users have **stable ids** (`seed-user-<username>`, `seedUserId` in
  `prisma/seed.ts`) so sessions survive re-seeds; keep it that way.
- `src/server/auth/config.ts` augments the `Session` type with
  `user.id` and `user.username`. There is **no role**: every account is a
  creator.
- Registration is a tRPC mutation `auth.register` (not a NextAuth callback). It
  creates the User plus an empty `CreatorProfile`.
- Sign-in (`authorize`) rejects users without a `CreatorProfile`.
  `/dashboard` redirects to `/creator`.
- `pages.signIn = "/sign-in"`.

## 7. Database / schema quirks

- **`prisma/db.sqlite` is committed on purpose** (team decision, 2026-12-05)
  so everyone works on the same data. It's a binary file: git can't merge
  two edits, so the last push wins. Pull before you start, and before
  committing it run **`bun scripts/compact-cache.ts`** with `pnpm dev`
  stopped (drops expired cache rows, re-strips cached API responses, VACUUMs).
  GitHub warns above 50 MB and rejects files over 100 MB; it was 67 MB before
  compaction and about 9 MB after. Restart `pnpm dev` after pulling a new DB
  (stale SQLite handle, see §17).

- SQLite has **no native arrays or enums**. All list/JSON data is a **`String`**
  column containing JSON, validated through helpers in `src/lib/json.ts`
  (`parseStringArray`, `parseJson`, `zPortfolioSections`, `scrapeResultSchema`,
  ...).
- Prisma client outputs to `generated/prisma` (gitignored). Regenerate with
  `pnpm prisma generate` or `prisma migrate dev`.
- **The schema is effectively frozen after the foundation.** Feature work should
  not add models casually. Additive nullable columns are OK — run
  `prisma migrate dev --name <change>` and commit the migration folder.
- Never edit an already-applied migration. If two branches add migrations, the
  later one rebases and regenerates.
- Seed order matters (FKs): pitchView → pitch → dynamicPortfolio → portfolioItem → connection →
  knownDeal → job → creatorProfile → session/account → user.
- Migration `20261205190000_creators_only` was a deliberate **destructive**
  exception: it deleted BUSINESS users and dropped `BusinessProfile`,
  `BusinessAnswer`, `Match`, `DynamicPortfolio.businessId` and `User.role`.
  `KnownDeal.businessHandle` stays: it names an off-platform brand.
- `PortfolioItem.thumbnailUrl` exists so portfolios show a cover image instead of
  loading the video.
- `CreatorProfile.brandPlan` (nullable text) holds the creator's "Personal Brand
  Plan", shown on the public portfolio. The brand-plan coach's persona and
  instructions are **developer-authored in code** (`BRAND_PLAN_AGENT` in
  `src/server/api/routers/creator.ts`) — never creator-editable. Migrations
  `20261205161304_creator_brand_plan` and
  `20261205162606_drop_brand_plan_agent_fields`.
- `Job.progress` is a nullable JSON string holding live progress steps
  (`{ steps: { at: number; label: string; kind?: "tool"|"text"|"info"|"result";
  done?: number; total?: number }[], updatedAt?: number }`). `done`/`total` are
  optional real item counts (e.g. covers downloaded) that make loaders show a
  determinate bar + "X / Y". Parse only via `parseJobProgress()` from
  `src/lib/json.ts` (null/`{}`/malformed → `{ steps: [] }`). Migration:
  `20261205150231_job_progress`.

## 8. OpenCode SDK integration (the biggest set of quirks)

Files: `src/server/opencode/client.ts`, project `opencode.json`.

- **Host is a process-wide singleton** guarded on `globalThis` (HMR-safe). Use
  `getOpenCodeHost()`. Never call `OpenCode.create()` per request.
- **`sessions.generate()` only returns the FIRST assistant message** and does NOT
  wait for tool execution. Do not use it for scraping/agent work.
- **Correct agent flow (use `runAgentPrompt`):**
  ```ts
  const host = await getOpenCodeHost();
  const session = await host.sessions.create({ location: { directory: process.cwd() } });
  await host.sessions.prompt({ sessionID: session.id, text: prompt });
  await host.sessions.wait({ sessionID: session.id });       // wait for idle
  const messages = await host.sessions.context({ sessionID: session.id });
  // concatenate message.content[].text where type === "assistant"
  ```
- **`runAgentPrompt`** wraps the whole thing in a timeout (default 120s) and is
  used by `creator.brandPlanChat`. Social/file scraping uses the streaming
  variant below.
- **Live progress uses `runAgentPromptStream(prompt, { onProgress, timeoutMs })`**
  (`src/server/opencode/client.ts`). Same prompt → wait flow, but while `wait`
  is pending it **polls `sessions.context()` every ~1s** and derives steps from
  newly seen content parts:
  - `type: "tool"` parts → friendly label from `name` (`Opening the page`,
    `Reading the page`, …) plus a short `state.input` summary (`url`, `query`,
    path, …; streaming input is a partial JSON *string*).
  - `type: "text"` parts → a one-line narration (truncated; raw JSON/arrays are
    skipped).
  - Steps are deduped by `messageID:partID` + status, and consecutive identical
    labels are dropped. Progress callbacks are try/caught and can never break a
    run.
  - On timeout it throws `AgentTimeoutError` carrying `partialText`, so scrapers
    can keep partial results.
  - **For job progress we poll `context()`** (steps/tool calls). This is *not*
    token streaming: the assistant text part only appears in `context()` once
    it's ready, so polling yields the whole reply at once.
  - `Job.progress` stores the accumulated steps (see §10); `ProgressStep` /
    `ProgressUpdate` types are aliased to the Zod types in `src/lib/json.ts`.
- **Token streaming uses `runAgentPromptTextStream(prompt, { onDelta, timeoutMs })`**.
  It subscribes to the host's global `events.subscribe()` stream (an **async
  iterable**) and forwards `session.text.delta` events for the session
  (`data.delta` = incremental text; `session.text.ended` carries the full text).
  `sessions.log({ follow: true })` is the **wrong** API here — it only carries
  **durable** events (it emits `log.synced`) and never the ephemeral text deltas.
  The chat route `/api/brand-plan/stream` forwards these deltas as NDJSON.
- **`server-only` was removed** from the client. The `server-only` package throws
  outside Next's `react-server` condition, which broke the Bun seed script.
- **Provider config lives in `opencode.json` (project root).** It registers a
  custom OpenAI-compatible provider `extractor`:
  - `EXTRACTOR_BASE_URL` → `settings.baseURL`
  - `EXTRACTOR_API_KEY` → credential via `env`
  - `EXTRACTOR_MODEL` → `models.default.modelID`
  - default model is `extractor/default`.
- Provider runtime package is `@opencode/ai/providers/openai-compatible`
  (present transitively as `@opencode/ai@2.4.5`).
- The **`browse` MCP server** (in `~/.config/opencode/opencode.json`) is what the
  agent uses for Instagram/TikTok. It drives the user's real browser.
- **Expired API key → scraping "degrades"** (returns `degraded: true` + note)
  instead of crashing. Create keys at
  <https://opencode.ai/console/account#api-keys>.
- Bun auto-loads `.env`; Next also loads it. The embedded host sees
  `process.env`, so `{env:...}` substitution in `opencode.json` works.

## 9. Scraping quirks (`src/server/scrape`)

- Contract: `ScraperService` with `instagram`, `tiktok`, `website`, `file`.
  Every method takes an optional `options: { onProgress?: ProgressHandler }`
  second arg and returns a normalized `ScrapeResult`; implementations **must
  degrade gracefully** (`degraded: true` + `note`) rather than throw.
- **TikTok uses the ScrapeCreators API** (`src/server/scrape/tiktok-api.ts`,
  `GET https://api.scrapecreators.com/v3/tiktok/profile/videos`, header
  `x-api-key: SCRAPECREATORS_API_KEY`). It's deterministic and avoids browser
  login walls: maps `aweme_list[]` → `ScrapeResult.posts` (caption, permalink
  `tiktok.com/@handle/video/<aweme_id>`, cover → thumbnail preferring the
  webp `dynamic_cover`, likes/views, `postedAt` from `create_time`, `@handles`
  from the caption) and profile fields from `aweme_list[].author`. On any error
  it degrades. If `SCRAPECREATORS_API_KEY` is unset, `tiktok()` falls back to
  the browser agent (below).
- **`options.bioOnly`** (`ScrapeOptions`): fetch only the first profile page
  and return bio + account stats, skipping post building and cover downloads.
  Onboarding uses it to seed the plan chat fast while the full 100-video import
  runs as an `IMPORT_TIKTOK_VIDEOS` background job. (Callers must not use it on
  the browser-agent fallback path — it ignores the flag and is far too slow.)
- **Covers are downloaded, not hotlinked.** `src/server/scrape/media.ts` saves
  each video cover to `public/uploads/tiktok-<aweme_id>.<ext>` (idempotent) and
  returns the `/uploads/...` path. TikTok serves HEIC, which browsers (and this
  ImageMagick build) can't decode, so non-web formats convert to JPEG via
  `magick`, falling back to `ffmpeg` (magick lacks the HEIC delegate; ffmpeg
  works). If a download/convert fails, the post keeps the remote CDN URL.
  `creator.importPortfolioItems` refreshes an existing item's thumbnail with the
  stored copy on re-import.
- **Instagram / TikTok / file** use `runAgentPromptStream` and forward
  `onProgress`. Social/file results recover partial output from
  `AgentTimeoutError.partialText`: full JSON first, then truncated-object retry,
  then individual complete `posts[]` objects (regex + Zod). Those recoveries
  return `degraded: true` with the captured posts/text intact.
- **Instagram / TikTok**: OpenCode agent + `browse` MCP against the real browser.
  Prompts ask for the **10 latest videos, newest first**, each with `thumbnail`
  (og:image/poster), `postedAt`, and `taggedHandles`.
- **Website**: `playwright-core`, headless, using system Chromium
  (`/bin/chromium-browser`, override with `CHROME_PATH`). Reads rendered
  `body.innerText` + `document.images` (NOT raw HTML). 30s nav timeout.
  Emits synthetic progress (`Launching the browser`, `Loading the page`,
  `Reading text and images`, `Captured N images`). A navigation timeout still
  reads whatever rendered and returns `degraded: true` + partial content.
  `playwright-core` is in `serverExternalPackages`.
- **PDF / image**: sent to the agent to extract text/links/pictures. Degrades.
- Live IG/TikTok is fragile (login walls, bot checks). Always keep the manual
  entry / seed fallback working.

## 9b. Local business discovery (`src/server/discovery`)

For creators with no warm intro: real local businesses that are **not on the
platform** but already work with UGC creators. Cities: Kingston, ON and
downtown Toronto (`toronto-on`, bbox Ossington → St. Lawrence, waterfront →
Bloor; all of Toronto is several thousand spots).

- **Cities** live in `cities.ts` (bbox, aliases, local terms). `resolveCity()`
  maps free-form creator input ("Kingston, ON", "ygk") → `kingston-on`; a bare
  "Kingston, Jamaica" does not match. Add a city there to support it.
- **Focus: food only for now** — cafes, dessert spots (bakery/ice cream/
  dessert cuisine), restaurants/local takeout (`CATEGORY_TAGS` in `osm.ts`).
  Kingston = Kingston, Ontario, Canada (verified: all K7K/K7L/K7M/K7P postal
  codes, province ON). Rows that fall out of focus are deleted on the next run.
- **Businesses come from OpenStreetMap** (`osm.ts`, Overpass API, bbox query).
  Public Overpass servers are often at capacity (502), so it **rotates
  mirrors**. The area-name lookup `area["name"="Kingston"]` hits **Kingston,
  Jamaica** — always use the bbox. Chains (`brand` tag, plus the
  `CHAIN_NAME_KEYS` denylist for chains OSM leaves untagged, e.g. BeaverTails,
  KINTON, Columbus Café) and institutional kitchens are dropped; same-name
  locations collapse via `nameKey`. Stored in `LocalBusiness` (brands are never
  platform users).
- **UGC check** (`ugc.ts`, deterministic, no LLM) via **ScrapeCreators**
  (`scrapecreators.ts`, `SCRAPECREATORS_API_KEY`): resolve IG handle (OSM tag →
  website social links → Google search; candidates ranked by name similarity
  and verified, since sites embed unrelated IG links) → IG profile (collab
  posts authored/co-authored by others; tags on posts with ≤4 tags — venue
  lineups tag 15–30 performers) → TikTok keyword search (videos naming the
  business; `is_paid_partnership`/`is_ad` flags). Then an **LLM pass**
  (`runAgentPrompt`, cached 30 days) keeps only real UGC creators and drops
  bands, venues, tourism/BIA/city accounts; a keyword heuristic is the fallback.
  Paid flags / `#ad` / `#gifted` weigh more; each creator counts once.
  → `CONFIRMED` (paid/collab evidence) | `LIKELY` (several organic creator
  posts) | `NONE_FOUND` | `ERROR`, plus evidence JSON (`ugcEvidenceSchema` in
  `src/lib/json.ts`). About 2–3 credits per business; the script prints
  `credits_remaining`. IG tagged-posts was dropped: it returned only the
  business's own undated 2018-era posts.
  Evidence is mirrored into `KnownDeal` (`syncKnownDeals`) so warm intros pick
  it up.
- **Why not the OpenCode agent?** Tested 2026-12-05: its `websearch` tool hangs
  about 60s per call and IG is login-walled via `webfetch`; a 6-café prompt timed
  out at 240s. The agent stays for summaries; discovery uses direct APIs.
- **Caching / rate limits**: every ScrapeCreators/Overpass/website call goes
  through `cached()` (`src/server/cache.ts`, `ScrapeCache` table, per-endpoint
  TTL 3–14 days, 404s negative-cached, in-flight dedupe). ScrapeCreators calls
  also pass `cache_max_age` (free upstream cache hits), are throttled (3 in
  flight, ≥250ms apart) and retry 429/5xx with backoff. Businesses checked in
  the last 14 days are skipped unless `force`.
- **Triggers**: `creator.updateProfile` with a supported city calls
  `maybeEnqueueCityDiscovery` (skips if fresh data or a job is already queued).
  Pre-scrape with `pnpm discover:local [city] [--limit N] [--force]`, which also
  writes `prisma/data/local-businesses.<city>.json`. **Commit that snapshot**:
  the seed imports it (no network/credits) so every machine starts ready.
  `--import` loads the snapshot only. **The snapshot is the source of truth**:
  `importCitySnapshot` replaces the city's `LocalBusiness` rows with exactly
  the file's rows (bulk `createMany`, ids preserved so detail links match on
  every machine; ~150ms for both cities), then re-derives `KnownDeal`s. Data
  discovered in the app after the last export is lost on re-seed, so run
  `pnpm discover:local <city>` (which re-exports) before committing.
- **Recommendations**: `creator.localBusinesses` → CONFIRMED/LIKELY businesses
  in the creator's city, boosted by niche fit and by mutuals who already made content for them (warm
  intro). Rendered by `src/components/creator/local-brands.tsx` on `/creator`.
  Optional input `{ cityKey?, search?, category?: cafe|dessert|food, take? }`:
  the toolbar has a **location picker** (supported `DISCOVERY_CITIES`, synced
  to `?city=`, "Make X my city" saves it via `updateProfile`), a debounced
  **search** (name / address / IG handle) and category chips with counts.
  Search/filter mode lists **every** matching spot (incl. `UNCHECKED` /
  `NONE_FOUND`, badged as such) with recommended ones first, paged 40 at a
  time ("Show more"); the unfiltered feed stays the top 12 recommendations.
  A creator with no city can still pick one and browse.
  - **Personal Brand Plan match** (`brand-plan.ts`): the default feed also
    includes businesses that keyword-match the creator's `CreatorProfile.brandPlan`,
    even with no UGC history (`NONE_FOUND` / `UNCHECKED`). Pure in-memory keyword
    matching (no model/network): it parses the plan's vertical/"Yes:" bullets →
    food keywords → the specific `cafe`/`dessert` categories plus name tokens;
    the broad `food` bucket is never used for category matching (a stray "local
    food" would otherwise match every restaurant), so food wording only counts
    via business-name matches. "No:" bullets exclude the same way. `planFit`
    adds `+0.2` to the sort score (below platform videos/mutuals), and no badge
    is shown. Falls back to today's behavior when `brandPlan` is null.
- **Creator videos per business**: evidence keeps the video URL + a durable
  thumbnail. Covers are downloaded at check time into **`public/ugc/`
  (committed)** as ≤480px JPEGs (`thumbnails.ts`), because CDN cover URLs
  expire and **TikTok oEmbed no longer returns `thumbnail_url`**. We never
  store video files: playback uses the platform embed player
  (`https://www.tiktok.com/player/v1/<id>`, IG `/p/<code>/embed`) in
  `src/components/creator/ugc-video.tsx`. `pnpm discover:local --thumbs`
  backfills thumbnails for free. Move `public/ugc` to S3/R2 once it grows
  past a few hundred MB.
- **On-platform videos count too**: portfolio videos whose caption names a
  business (`@handle` or its full name, e.g. `@laylowcafe` → Lay Low) are
  shown with it and make it recommendable even before a UGC check.
- **City inference**: a creator with no city is placed by caption hashtags
  (`DiscoveryCity.hashtags`, e.g. `#kingstonontario`, `#queensuniversity`).
- Detail page: `/creator/local-brands/[id]` (`creator.localBusiness`).
- **Creator dashboard (`/creator`) = the ways to land a brand + your
  pitches**, as tabs in `src/components/creator/opportunities.tsx`
  (`?path=intros|local|pitches`, counts on each tab; opens Pitches when one
  needs attention, else the first non-empty path): warm intros
  (`connection.suggestions`, named/linked to local businesses) and local
  brands (`LocalBrands embedded`). The old "On Creator Circle" tab
  (`creator.platformBrands`) was removed with business accounts. Profile/
  portfolio/mutual links live in a "pitch kit" side column; a setup strip
  shows only missing steps. Don't go back to a grid of equal nav cards.
- Without `SCRAPECREATORS_API_KEY`, discovery still saves OSM businesses but
  leaves them `UNCHECKED` (nothing is recommended).

## 9c. Cold pitches to local brands (`src/server/pitches`, `pitch` router)

The creator-side flow for reaching a local business with no warm intro.
**The creator always sends the message themselves** (no sending connector):
email opens a pre-filled `mailto:`, **phone** shows an AI call script with
`tel:` Call and `sms:` "Text Them the Link" buttons, TikTok copies the text
and opens the business profile (TikTok DMs can't be pre-filled). Instagram is
not a channel, and a website contact-form channel was built and then removed
on request. **Every business must have a way to reach it**: the composer picks
email → phone → TikTok, and when the lookup finds nothing it shows a Google
Maps search (`mapsUrl`, always returned), which lists a number for nearly
every food spot.

- **Flow** (`PitchComposer` on `/creator/local-brands/[id]#pitch`): if a
  mutual already made content for them, a warm-intro request is the primary
  action and the cold pitch is secondary. Businesses with no UGC history can
  still be pitched, with a "No UGC history found" warning. Creator picks the
  offer (`GIFTED|PAID|OPEN`, no rate field) and channel (`EMAIL|PHONE|TIKTOK`) →
  contact lookup → AI draft → edit → send → "I sent it".
- **Contact lookup** (`contact.ts`, `pitch.findContact`) returns `emails`,
  `phones` and `mapsUrl`. `scanWebsite`: home page, and if it has no email,
  up to 4 of the contact/about/catering links it actually links to (then
  `/contact`, `/contact-us`); decodes Cloudflare `data-cfemail`; collects
  `tel:` links. Phones also come from **`LocalBusiness.phone`** (OSM
  `phone`/`contact:phone` tags; backfill with `pnpm discover:local <city>
  --phones`, free from the cached Overpass response). Then TikTok bio
  (`tiktokProfileBio`) → Google results, only when the website found no
  email. **Google snippets are full of other businesses' emails** (about half
  were wrong in testing: directories, recruiters, the city), so a Google email
  only counts if its domain is the business website or the address contains a
  4+ letter word from the business name (`emailBelongsTo`); Google phones only
  come from results about the business. Cached (`site-contact:v3:<url>` 7d,
  `pitch-contact:v7:<id>` 14d). Measured on the 68 recommended spots: 43
  email, 17 phone-only, 8 Google Maps only.
  **Instagram `business_email` is always null** for logged-out scrapers
  (tested on 13 spots), so it isn't a source. The full (untrimmed) IG profile
  does return `bio_links`, a possible future source for stale websites.
  **Wix sites embed Sentry DSNs** (`<hex>@sentry-next.wixpress.com`) that look
  like emails; `JUNK_RE` filters them and other asset/no-reply addresses.
- **Phone** pitches are a spoken call script with no `{link}` (`sharedRules`
  forbids URLs and asks to text the link after; `runDraft` strips any link),
  and "I Called Them" marks it sent. The text button sends the tracked link
  (`via=phone`).
- **Drafting** (`draft.ts`, `runAgentPrompt`, 60s): pitch + follow-up prompts
  from the creator's niche/bio/videos/brand plan and the business's UGC
  evidence; plain-template fallback, so drafting never fails. Messages store a
  literal **`{link}`** placeholder, swapped for the tracked link per channel
  when shown/sent (`fillLink`), so switching channel never leaves a stale
  link. The JSON schema's `subject` must be `nullish` (TikTok drafts return
  `"subject": null`; `.optional()` rejected them and silently fell back).
  Follow-ups must never hint that we know the link was opened.
- **Tracked link** `/r/<token>?via=email|tiktok` (`src/app/r/[token]/route.ts`):
  logs a `PitchView` and 302s to `Pitch.linkUrl` → the creator's latest
  published portfolio → their TikTok. The creator's own opens and bot/preview
  user agents (`BOT_UA`, includes `HeadlessChrome`, mail scanners, Slack…)
  are not counted. The first real open moves `SENT → VIEWED`.
- **Tailored portfolio per pitch** (`src/server/pitches/portfolio.ts`):
  `pitch.create` enqueues a **`GENERATE_PITCH_PORTFOLIO`** job that builds a
  portfolio for that business and sets `Pitch.linkUrl = "/p/<slug>"` so the
  tracked `{link}` lands on it. It also sets `Pitch.portfolioId`,
  `Pitch.portfolioJobId` and `Pitch.portfolioStatus`
  (`NONE|GENERATING|READY|FAILED`).
  **Video selection is agentic** (`src/server/pitches/select-videos.ts`): the
  model reads the creator's video captions/tags (business mentions first, up to
  60 candidates) and returns 4-6 ids that fit the brand; if the model is
  unavailable or returns nothing usable it falls back to `recommendIds`
  (caption name match → most-popular). Studio template + its default
  "Studio · Snow" palette (legacy `figma` key, now brand-colored), titled
  with the creator's TikTok handle (`@name`), else their display name. Steps ("Loading your videos", "Reading N captions",
  "Picked N clips for X", "Building your portfolio page", "Your portfolio is
  ready") go to `Job.progress`; the composer polls `pitch.portfolioProgress`
  (reads `Job.progress` via `portfolioJobId`) for a live status list like the
  warm-intro draft. **Edit Portfolio** opens `/creator/portfolios/<id>` (the
  editor's autosave updates the live page). `pitch.generatePortfolio`
  retries/refreshes and **updates the same portfolio row**
  (`existingPortfolioId`), so the slug/link never changes. A failed/absent
  build just falls back to the creator's default portfolio.
- **Statuses** (`src/lib/pitch.ts`, shared with the UI): `DRAFT → SENT →
  VIEWED → REPLIED → AGREED ("Making content") → POSTED → DONE`, plus
  `DECLINED` / `NO_RESPONSE`. Manual except VIEWED. POSTED takes an optional
  video URL, upserted into `KnownDeal` so it becomes a warm-intro path.
- **Recommendations, not automation** (`pitchNudge`): waiting on a reply is
  measured from `sentAt`; at 5 days suggest a follow-up (AI-drafted, not
  saved; "I sent the follow-up" calls `markSent`, which resets `sentAt`), at
  14 days suggest "No response". `AGREED` for 10+ days nudges to post.
- **Seed**: `prisma/sample-pitches.ts` still exists (runnable alone with
  `bun prisma/sample-pitches.ts`) but is **no longer called by `db:seed`** and
  targets the removed `ygk` creator, so it no-ops on the current seed (only
  `naveini` exists).
- **Schema**: `Pitch` (unique per creator + business; `contactEmail`,
  `contactPhone`) and `PitchView`; `LocalBusiness.phone` (also in the city
  snapshots). `Pitch.portfolioId` (plain column, no FK) + `portfolioStatus`
  track the auto-generated tailored portfolio. Migrations:
  `local_brand_pitches`, `pitch_contact_url`, `business_phone`,
  `drop_pitch_contact_url` (the form channel's column was dropped with a new
  migration rather than editing the applied ones), `pitch_portfolio`.
  `Pitch.localBusinessId` is a **plain column, no FK**, because
  `importCitySnapshot` deletes and re-creates `LocalBusiness` rows (same ids)
  on every seed, and a cascade would wipe pitches. `businessName` is
  snapshotted for the same reason.

## 9d. Warm intros from TikTok followers (`src/server/connections`)

- **TikTok following lists are not readable.** ScrapeCreators'
  `/v1/tiktok/user/following` returns an empty list for every account (tested
  2026-12-05 on @naveini, @charlidamelio, @mrbeast) and still charges 1 credit.
  TikTok's official APIs don't expose the graph either. **Followers work**:
  `/v1/tiktok/user/followers` (`tiktokFollowers()` in `scrapecreators.ts`),
  50 per page via the `min_time` cursor, 1 credit per page, roughly 6s per
  page (7.8k followers took about 15 minutes). Pages are cached 3 days per cursor.
- `syncTikTokFollowers(creatorId)` stores **every** follower as a `Connection`
  (`platform: TIKTOK`, `followsYou: true`, `isMutual: false`) so brands
  discovered later match without a re-fetch. Bulk createMany/updateMany
  (SQLite has no `skipDuplicates`). Unfollows are not removed yet.
- Matching = followers ∩ `KnownDeal.creatorHandle` (filled from local-business
  UGC evidence). `connection.suggestions` includes `isMutual OR followsYou` and
  returns `relation: MUTUAL | FOLLOWER`; `connection.list` hides follower-only
  rows (can be thousands); `connection.followerStatus` summarises them.
- Triggered by the creator (button in `FollowerSync`, `/creator/intros` + the
  dashboard intros tab) → `SYNC_TIKTOK_FOLLOWERS` job (`{ creatorId }`), or
  `pnpm sync:followers <username> [--pages N]`. Not auto-run on onboarding
  because it costs about followers/50 credits. Default cap 200 pages (10k followers).
  It blocks the single job poller while running.
- The full follower sync can take more than 10 minutes for a large account. Its
  progress shows in the UI (follower count every 500).
- **Committed snapshot**: `pnpm sync:followers <username>` also writes
  `prisma/data/tiktok-followers.<tiktok-handle>.json` (handle + nickname,
  one per line). The seed loads every such file onto the creator with that
  TikTok handle (`importFollowerSnapshots`, no network, <1s), so **commit the
  snapshot** after a re-sync. `--export` rewrites it from the DB, `--import`
  loads all snapshots. @naveini's (7,673 followers, 8 brand-creator matches →
  10 intros) is committed.
- **@naveini's profile is a snapshot too** (`prisma/creator-snapshot.ts`):
  `prisma/data/tiktok-creator.naveini.json` (a `ScrapeResult`: name, bio,
  follower/following/like totals, avg views, up to 100 latest videos with
  stats). Covers live in `public/seed/tiktok/` but are **gitignored**: they
  ship as `prisma/data/seed-tiktok.zip`, which `pnpm db:seed` extracts
  (`ensureSeedCovers`, idempotent, via system `unzip`) and
  `saveCreatorSnapshot` re-zips on refresh (system `zip`). The seed loads the
  JSON **only** — the live TikTok scrape fallback is commented out in
  `scrapeProfiles()` and a missing/invalid snapshot now fails the seed with a
  pointer to the refresh command. Refresh with
  `bun scripts/creator-snapshot.ts naveini` (or `--from-db`); degraded or empty
  results are never written. Commit the JSON and the zip (not the covers).

## 9e. Agent-written warm intro messages (`src/server/intros/draft.ts`)

Warm intros are a personal DM to the follower/mutual who made content for the
brand, written by an agent that researches first. No templates in the UI.

- `draftWarmIntro({ creatorId, personHandle, localBusinessId | businessHandle,
  force?, onStep })` research steps (each streamed as a step):
  1. the person's TikTok bio + latest ~10 captions (`tiktokProfileFeed`,
     `/v3/tiktok/profile/videos`, 1 credit, cached 7d),
  2. their posts about the brand (`LocalBusiness.ugcEvidence` for that handle
     + `KnownDeal` captions),
  3. common ground (`findCommonGround`: city terms/hashtags from
     `DiscoveryCity`, shared non-generic hashtags, niche words),
  4. `runAgentPrompt` (60s) → JSON `{ message, hooks }`. `hooks` are the
     details it used, shown as "Based on" chips.
- Prompt rules that mattered in testing: open with one concrete detail from
  *their* content; never invent shared history **or the creator's own
  experiences** (the model claimed "the first time I went" until told not to);
  no follower counts/views/sponsorship, no "I researched you"; no em dashes;
  hooks use they/their. `withSignOff` puts the creator's first name on its own
  line (models run it into the last sentence or drop it).
- Creator context is `creatorContext()` (profile, niche, bio, brand plan,
  city, portfolio captions). **New onboarding answers go there** so every
  draft uses them.
- Drafts are cached in `ScrapeCache` (`intro-draft:v1:<creatorId>:<person>:
  <businessId|handle>`, 30d; `force` rewrites). Only AI drafts are cached;
  without the model it returns a template built from the same research
  (`ai: false`, the UI says so). `connection.suggestions` attaches cached
  drafts (`draft`), and still returns the template `message`.
- Route: `POST /api/intros/draft` streams NDJSON `{step}` … `{done, draft}` /
  `{error}`. UI: `src/components/creator/intro-draft.tsx` (`IntroDraft`:
  "Write a Personal Message" → live steps → editable draft, Copy, Open on
  TikTok, Rewrite), used on `/creator/intros`, the dashboard intros feed and
  the warm-intro box in `PitchComposer`. About 15–20s and about 1 credit per new
  person.

- **Intro cards** (`src/components/creator/warm-intro-card.tsx`,
  `WarmIntroCard`, used by `/creator/intros` and the dashboard feed) are
  deliberately minimal (user feedback: the first version had too much text
  and too many buttons): **brand name, "Known for" tags, the person's video
  about the brand, the message**. One main action, "Copy & Open Their
  TikTok" (copies the DM, opens their profile), plus a small "Rewrite" link.
  **Every intro arrives pre-written**: `IntroDraft` (`auto`, default on)
  starts drafting when the card is within 300px of the viewport, through a
  page-wide client queue of **3 at a time** (`acquireSlot`/`releaseSlot`);
  the rest show "next in line" until a slot frees up. Cached drafts render
  instantly and never re-run. Measured: 4 uncached of 10 intros → all done in
  about 20s, peak 3 concurrent.
  The video comes from `LocalBusiness.ugcEvidence` (durable `/ugc/`
  thumbnail) or the `KnownDeal` post URL and plays in `VideoModal`.
  `connection.suggestions` still returns `video` + `brand` facts (address,
  socials, creator count) for richer views; the card doesn't show them.
  Layout: the message column stretches to the video tile's height
  (`sm:items-stretch`, textarea `flex-1` + `field-sizing-content` so it
  never cuts text on phones); Copy sits left, Rewrite right. The tile shows
  the person's display name as the title and `@handle` as the subtitle
  (`personName`, null when it equals the handle), both truncated.
- **Brand brief** (`src/server/intros/brand-brief.ts`): the agent reads the
  brand's website (title/meta/visible text via `fetchPage` from
  `pitches/contact.ts`), IG bio + captions, TikTok bio and creators'
  captions → `{ summary, knownFor }`. Cached `brand-brief:v1:<id>` 30d (AI
  results only), at most 2 at a time. It surfaces things that matter for a pitch
  (The Tea Room "announced it is closing", The Shuroop "temporarily
  closed"). The intro writer reads it too (step "Reading up on <brand>").
- **Curated order** (`src/server/intros/rank.ts`, `ensureRanking`): an
  agent ranks every intro for *this* creator using **rubric decomposition +
  3-pass majority consensus** (v5) instead of free-form 0–100 holistic LLM
  scoring. Research (cached): each person's TikTok feed, each brand's brief,
  deal facts (recent? paid? still open?), common ground. Candidates are sorted
  canonically by `id` before prompting so position bias cannot shift runs, and
  recency is bucketed (`recent | moderate | old | unknown`). Three parallel
  `runAgentPrompt` passes emit ONLY discrete anchored rubric labels
  (`contentSimilarity: high|medium|low`, `brandFit: high|medium|low`,
  `brandStatus: open|uncertain|closing`, `skip`, `reason`), aggregated via
  majority vote (`mergeRubricVerdicts`, safety-first ties on `closing`).
  Deterministic TypeScript math (`scoreFromRubric`) computes the exact 0–100
  score from the consensus rubric + objective deal/recency/relationship/common-ground
  signals and attaches `fit.rubric` (breakdown + consensus agreement). Runs in
  the background (`globalThis.__introRankInflight`); until ready,
  `connection.suggestions` orders by `quickScore` (tie-broken by `id`) and sets
  `rankingPending`. Cached **in memory and in `ScrapeCache`**
  (`intro-rank:v5:<creatorId>:<hash of candidate ids + profile name/bio/niche/city/brandPlan>`,
  7 days; fallback 10 min). Intros below `SKIP_BELOW` (25) are hidden:
  `CLOSING_RE` (expanded to catch `"currently closed"`, `"preparing to reopen"`,
  `"auctioning equipment"`, …) and `brandStatus === "closing"` force score `0`;
  `contentSimilarity === "low"`, `brandFit === "low"`, `skip`, or `MISMATCH_RE`
  force score `10`. Scores `>= RECOMMENDED_AT` (60) get `recommended: true` →
  tilted green **#recommended** sticker.
- **Multi-agent eval & consistency suite (`pnpm eval`)**:
  `src/server/evals/{metrics,judge,legacy-ranker,runner}.ts` +
  `scripts/eval-agents.ts` (runs read-only under Bun against committed
  `@naveini` + Kingston snapshots; never mutates the DB — `draftWarmIntro` and
  `classifyCreators` accept `skipCache: true`). Supports `--suite
  <all|unit|ranking|ugc|brief|intro|pitch|videos>`, `--runs N`, `--consensus K`,
  `--no-legacy`, `--no-judge`, `--no-save`, `--out <path>` (default
  `docs/eval-report.json`). Measures multi-run ranking consistency (Kendall's τ,
  Spearman's ρ, skip agreement, `#recommended` agreement, Top-3 Jaccard, score
  drift) head-to-head against the legacy v4 holistic ranker, plus UGC classifier
  F1, brand-brief closing detection, warm-intro/cold-pitch guardrails +
  LLM-as-a-Judge, and video-selector validity/overlap.
- `creatorContext()` infers the creator's city from caption hashtags when
  `CreatorProfile.city` is empty (the shared DB's naveini has no city).
- TikTok's embed player shows "Watch on TikTok" instead of playing in
  headless Chrome (Playwright screenshots); it plays in a real browser.

## 10. Job worker quirks

- DB-backed `Job` table + an **in-process poller** started by
  `src/instrumentation.ts` at server boot (`startJobWorker`, 2.5s interval).
- Job types: `SCRAPE_INSTAGRAM|SCRAPE_TIKTOK|SCRAPE_WEBSITE|PARSE_FILE|
  DISCOVER_LOCAL_BUSINESSES|SYNC_TIKTOK_FOLLOWERS|IMPORT_TIKTOK_VIDEOS|
  GENERATE_PITCH_PORTFOLIO`.
  `IMPORT_TIKTOK_VIDEOS` (`{ creatorId, handle }`) scrapes the latest 100
  videos and imports them (`importTikTokVideos` in
  `src/server/scrape/import-videos.ts`, shared with `importPortfolioItems`); it
  throws (job FAILS) when nothing was imported so onboarding can offer a retry.
  `GENERATE_PITCH_PORTFOLIO` (`{ creatorId, localBusinessId, pitchId }`) builds
  the pitch's tailored portfolio and points its tracked link at it (see §9c);
  it's DB-only and quick. Nothing enqueues the four generic scrape types right
  now (the business flow did); the handlers stay for reuse.
  `DISCOVER_LOCAL_BUSINESSES` (`{ cityKey, limit?, force? }`) can run for
  minutes and blocks the single poller meanwhile.
- Statuses: `PENDING → RUNNING → DONE|FAILED`; `payload`/`result` are JSON strings.
- **Progress**: each job gets a `createJobProgressWriter(jobId)` in
  `processNextJob`. Handlers receive `ctx = { jobId, onProgress }`; the four
  scrape handlers forward `ctx.onProgress` into `ScraperService` and discovery
  forwards it to `discoverCity`. The writer accumulates steps in memory and writes
  `Job.progress` at most once per ~1.5s (serialized promise chain; capped at 80
  steps), then always flushes a final `Job completed` / `Job failed` result step
  before writing `DONE`/`FAILED`. Progress-write errors are swallowed and never
  fail the job.
- **TikTok import count**: `fetchTikTokProfileVideos` (`tiktok-api.ts`) reports
  `done`/`total` as each cover finishes downloading, so `ScrapeProgress` shows a
  determinate bar + "X / Y videos". Both the onboarding step and the profile
  editor's "Import from TikTok" (`creator.importTikTok` enqueues
  `IMPORT_TIKTOK_VIDEOS` and polls `tiktokImportStatus`) use it.
- **Single sequential poller**: a slow LLM/scrape job blocks later jobs.
- Handlers live in `src/server/jobs/worker.ts`. Unknown type → job FAILS with a
  clear error.
- Prisma query logs are OFF by default (the poller spams them). Set
  `DEBUG_PRISMA=1` to see queries.

## 11. tRPC routers

Wired in `src/server/api/root.ts`: `auth`, `creator`, `portfolio`,
`connection`, `pitch`. Procedures are `publicProcedure` or `protectedProcedure` (session
required). All inputs validated with Zod. Use `ctx.db`.

Key mutations:
- creator: `updateProfile` (TikTok-only handle; no `handleIg` input),
  `addPortfolioItem` (supports `thumbnailUrl`), `importPortfolioItems`
  (bulk-import scraped TikTok videos, dedupes by URL), `importTikTok`
  (profile editor: save handle + enqueue `IMPORT_TIKTOK_VIDEOS`, returns
  `jobId`), `removePortfolioItem`,
  `previewSocial` (live **TikTok** scrape only), `addConnection`,
  `brandPlanChat` / `updateBrandPlan` (Personal Brand Plan: a single
  Claude-style coach conversation; the agent proposes the plan in
  `<plan>...</plan>` and the app saves it on the creator's approval).
  Creators are **TikTok-first**: onboarding scrapes TikTok (viewable without
  login) and auto-imports the latest videos as portfolio items.
  `CreatorProfile.handleIg` stays in the schema for backward-compat but creators
  no longer set it.
- creator (onboarding, §13): `startTikTokOnboarding` (save handle, fast
  `bioOnly` prefill, enqueue `IMPORT_TIKTOK_VIDEOS`, returns `jobId`),
  `tiktokImportStatus` (poll a job's status + parsed `progress` steps +
  `result`), `discoveryCities` (the `DISCOVERY_CITIES` picker).
- portfolio: `list`, `getById`, `getBySlug`, `create`, `update`, `remove`.
- connection: `list`, `add`, `remove`, `import`, `suggestions` (warm intros),
  `syncTikTokFollowers` / `followerStatus` (see §9d).
- creator (discovery): `localBusinesses` (recommendations + discovery status),
  `refreshLocalBusinesses` (enqueue city discovery).
- pitch (§9c): `list`, `statuses`, `forBusiness`, `findContact`, `create`,
  `generatePortfolio`, `redraft`, `update`, `markSent`, `setStatus`,
  `followUp`, `remove`.

## 12. Frontend / theme quirks

- **Design system = flat neobrutalist.** No glass: LiquiKit, `GlassCard`,
  `GlassProvider` and the `glass-surface` utility were removed (2026-12-05).
  Surfaces are `Card` (`src/components/ui/card.tsx`): one `div`, bright-snow
  fill, 2px ink border, `rounded-chunky`, hard `shadow-brutal` (`compact` →
  `shadow-brutal-sm`); layout + padding go straight on `className`.
  `BrutalButton`, `Badge` (tones `sky|gold|rose|ink|snow`) and
  `SectionHeading` share the language: 2px ink borders, hard offset shadows
  (`shadow-brutal*`), chunky radii, bold type, saturated accents. Tokens
  `--color-ink`, `--color-cream`, `--radius-chunky/-ier`, `--shadow-brutal*`
  live in `@theme`. Body is flat snow with a faint 32px blueprint grid.
- Don't reintroduce translucency (`bg-white/80`, `backdrop-blur`), soft drop
  shadows (`shadow-lg`) or `rounded-xl/2xl` panels. Inner panels use
  `bg-bright-snow` + `rounded-chunky`; small chips may use `rounded-lg`.
  Inputs stay `bg-white` via `field.ts`.
- **Loaders** (Figma "Creator Circle — Loaders"): `src/styles/loaders.css` is
  a verbatim copy of `public/brand/loaders/loaders.css` (keep them in sync;
  demo at `/brand/loaders/index.html`), imported in the root layout. Use the
  React wrappers in `src/components/ui/loaders.tsx`:
  `PageLoader` (route/page loads; `src/app/loading.tsx` uses it),
  `MarkSpinner` / `InlineLoader` (small waits, tab counts), `ThinkingBlocks`
  (portfolio generation, Nova "thinking"), `ScrapeProgress` (TikTok imports,
  discovery jobs: latest `progress` step as the pill), `SkeletonCard` /
  `SkeletonList` (lists while a query `isLoading`), and `BrutalButton busy`
  (pending mutations: disables, `aria-busy`, hopping dots; drop the "…"
  from the busy label). Don't write "Loading…" text states. `loaders.css` is
  unlayered and beats Tailwind utilities, so size variants
  (`cc-skeleton--fill`, `cc-blocks--sm`, `cc-busy-dots--em`) live under
  "Loader tweaks" in globals.css with doubled selectors. The landing hero's
  animation classes are `cc-hero-*` so they don't collide with the loaders'
  `cc-mark` / `cc-arc-a|b`.
- **Tailwind v4 gradient syntax**: use `bg-linear-to-*`, not `bg-gradient-to-*`.
- Exact palette (full 100–900 scales in `src/styles/globals.css`). One
  deliberate exception: `--color-go-green` (#3ddc84), only for the warm-intro
  #recommended sticker (user request).
  Palette:
  `cool_sky #5aa9e6`, `sky_blue #7fc8f8`, `bright_snow #f9f9f9`,
  `royal_gold #ffe45e`, `rose_kiss #ff6392`. Light theme only.
- **Brand = Creator Circle** ("Turn your circle into brand deals." /
  "Warm intros beat cold outreach"). Assets live in `public/brand/` (two-arc
  mark in sky + rose with ink hard shadow, wordmark, horizontal/stacked
  lockups, app icons, `intro.mp4`, `intro.html` with the brand notes). Use
  `src/components/brand.tsx` (`BRAND` constants, `BrandMark`, `BrandLockup`)
  and never hand-type the name or redraw the mark. Favicon is
  `/brand/favicon.svg` + `/favicon.ico`; apple icon `/brand/apple-icon.png`
  (PNG/ICO rendered from the SVGs with macOS `qlmanage` + `sips`). The share
  card is the static `/brand/meta.png` (1920×1080), referenced from the root
  `openGraph.images` / `twitter.images`; `metadataBase` (from `SITE_URL`) makes
  those absolute. The brand
  wordmark font is Geist 900, which matches the app font.
- **Landing hero animation** (`src/components/brand-hero.tsx`) is a ~0.75s
  pure-CSS take on `intro.html` (keyframes under "Brand hero intro" in
  globals.css, `cc-*` classes; per-element delays inline). Resting styles are
  the final frame, so reduced motion just disables animations. Tailwind v4
  `rotate-*` uses the `rotate` property, so it composes with keyframe
  `transform`s; the blob's rotation lives on the inner div anyway.
- **Landing scroll motion** (Stan-style, in our brutalist skin) lives in
  `src/components/landing/`: `motion.tsx` (`LandingMotion`, mounted once in
  `page.tsx`) is the only JS. It one-shot reveals `[data-reveal]` (variants
  `stamp`, `stamp-r`, `pop`, `bubble`; stagger via inline `--reveal-delay`)
  and writes a live `--p` on `[data-progress]` (`scroll` = viewports from the
  top for hero parallax, `view` = 0→1 through the viewport for the portfolio
  fan, `pin` = 0→1 along a sticky track + `data-step` for scene switching).
  Sections: `hero-stage` ("TikTok in, portfolio out": phone playing a TikTok
  → marching arrow through the mark → portfolio link card, plus stickers),
  `circle-flow` (mutuals orbit the creator; hot mutuals unlock intro tickets),
  `local-scan` (the second way in, after the circle; a 300vh pinned track
  at md+ like `pinned-steps`: the city map is a window onto a 1.8× layer
  and each `data-step` pans it (`--tx0..2`/`--ty0..2` from `panTo`) to the
  next spot (café → dessert → restaurant), switching the chip, pin, name
  flag and spot card; scene 0 is the resting state for phones/no-JS/reduced
  motion; CSS "Local scan" in globals.css; live `LocalBusiness` counts from
  `page.tsx`, hidden when the DB has none),
  `pinned-steps` (300vh sticky split: step rail + phone screen swaps, md+
  only), `portfolio-deck` (two rows of portfolio link cards sliding opposite
  ways), `coach-demo` (Nova chat). Compositions deliberately differ from
  stan.store (concepts borrowed, layouts not). Device + screens are in
  `phone.tsx`; the device is a stylized ink slab on purpose (photoreal phones
  clash with the neobrutalist theme). **Real TikTok media**: screens use the
  demo creator @naveini's covers/avatar from `tiktok-media.json` +
  `public/landing/tiktok/` (committed), refreshed with
  `bun scripts/landing-media.ts [handle]` (needs `SCRAPECREATORS_API_KEY`;
  resizes with `magick` or macOS `sips`). It keeps 40 covers (first one
  540px for the hero phone, the rest 360px tiles): screens use covers 0–8
  and the portfolio deck gives each of its 10 cards its own 3
  (`DECK_START`), so no two mocks repeat a video. An empty manifest falls back to
  palette gradient tiles. CSS is "Landing motion" in globals.css; anything
  hidden/offset is gated on `html.cc-motion-on`, which is never set without
  JS or with reduced motion, so the static page is always complete. Reveals
  use the individual `translate`/`rotate`/`scale` properties and parallax
  uses `transform`, so neither clobbers Tailwind's `translate-*`/`rotate-*`.
- **Every page sets a title** (`export const metadata = { title }`, rendered
  as "%s · Creator Circle"). Client-component pages (sign-in/up) set it in a
  tiny route `layout.tsx`; `/p/[slug]` uses `generateMetadata` (cached lookup).
  Branded `src/app/not-found.tsx` / `error.tsx` use `BrandMessage`
  (`src/components/brand-message.tsx`).
- **Form fields**: use `fieldClass` / `textareaClass` / `labelClass` /
  `hintClass` from `src/components/ui/field.ts` (the wizard re-exports them).
  Don't paste per-file input class strings. Inner panels use
  `bg-bright-snow` + `rounded-chunky`, not `bg-white/80` / `rounded-xl`.
- **Onboarding is a shared 5-step wizard.** `src/components/onboarding/wizard.tsx`
  exports `Wizard` (controlled `current` + `steps` array, numbered indicator,
  progress bar, Back/Next, per-step `isValid`/`onNext`), plus `WizardNotice`,
  `WizardSummary`, and the form field consts (`fieldClass`, `labelClass`, …).
  It is presentational — no tRPC — so both flows reuse it. Steps persist
  progressively via each step's `onNext`; the final step calls `onComplete`.
  Onboarding pages use `SectionHeading` + `Card`.

- **Agent/chat responses render Markdown** via `src/components/ui/markdown.tsx`
  (`react-markdown` + `remark-gfm`; safe by default — no raw HTML). Used in the
  brand-plan chat (live stream, proposed plan, saved plan) and the public
  portfolio's Personal Brand Plan. The agent prompt (`brand-plan.md`) may use
  bold / short lists / links.
- **Copy casing (follows stan.store):** buttons, tabs, nav actions, CTA
  links **and headings** (page titles, section h2s, card/step titles) are
  **Title Case** ("Join as a Creator", "Warm Intros Through Your Mutuals";
  short words a/an/the/as/to/for/on/in/of/with/per stay lowercase).
  Subtitles, labels, FAQ questions, body copy and mock-UI text stay
  sentence case. Section kickers are `text-xs font-black tracking-[0.2em] uppercase`
  in rose. Labels built from keys go through a `titleCase()` helper.
- **Text wrapping:** the base layer sets `text-wrap: balance` on h1–h4 and
  `pretty` on p/li, so avoid hand-placed `<br>`s to fix orphans.
- **How it works rail** (`pinned-steps.tsx` + "Pinned steps" CSS): one rail
  segment per step, filled by `clamp(0, p*3 - i, 1)` at md+ only. Only
  `.cc-step-text` fades/nudges; dots stay solid on the rail (upcoming dots go
  blank). The `3` in the CSS must match `STEPS.length`.

- **Portfolio system** (merged 2026-12-05): `templateId` picks one of three
  real layouts in `src/components/portfolio/templates/{classic,studio,editorial}.tsx`
  (dispatched by `portfolio-view.tsx`, shared helpers in `templates/shared.tsx`):
  `classic` neo-brutalist, `studio` = the Figma design (phone-bezel tiles,
  Numbers band, CTA band), `editorial` magazine. Templates use **container
  queries** (`@container` root + `@2xl:`/`@4xl:`) so the editor's Desktop/Mobile
  preview is accurate. Google Fonts (`src/lib/fonts.ts`, `theme.font`) load via
  a `fonts.googleapis.com` link; palettes live in `src/lib/palettes.ts`
  (including Studio Grape/Verde/Midnight) and carry a suggested font.
  `portfolio.create` accepts `brandName` (off-platform `LocalBusiness`, no FK),
  `itemIds`, `palette`, `font` and section `include` toggles.
  - **Guided "Build a portfolio"** (`/creator/portfolios/new`,
    `build-portfolio.tsx`): business select (`portfolio.brandTargets` ← 
    `LocalBusiness`), text search, and a selectable newest-first grid. The shared
    `VideoPicker` (`video-picker.tsx`) also powers the editor's add-video grid;
    it recommends by brand match else most-popular and shows **6 tiles + "View
    more"**.
  - **Per-video/account stats are cached** (`PortfolioItem.views/likes/shares/
    postedAt`; `CreatorProfile.followingCount/totalVideos/totalLikes/
    statsUpdatedAt`; migration `20261205180930_tiktok_video_stats`), filled on
    TikTok import/re-import. Stat values render compact ("2.4M") via
    `formatStatValue` so wide numbers never overflow.
  - **Performance/charts are hidden** for now (`buildSections` omits the section,
    templates skip `type === "charts"`, the editor drops saved charts + the add
    button). Stats tiles + per-video chips stay; `portfolio-charts.tsx` is kept
    for later.
  - `site-header-gate.tsx` hides the app header on `/p/*`. The public label is
    "Creator Portfolio" (not "UGC Portfolio").

## 13. Routes

- `/` landing · `/sign-in` · `/sign-up` · `/dashboard` (→ `/creator`)
- `/creator` · `/creator/onboarding` (3 steps: TikTok handle → preferred name
  + optional city → plan chat with Nova; the 100-video import runs in the
  background and finishing is gated on a saved plan *and* a successful import.
  "Done" is inferred from `handleTiktok && brandPlan`, so it redirects to
  `/creator` once complete) · `/creator/profile` (3 big tabs: Details · Videos ·
  Business Plan) · `/creator/intros` · `/creator/portfolios` ·
  `/creator/portfolios/new` (guided Build a portfolio) ·
  `/creator/portfolios/[id]` (Wix-style editor)
- `/p/[slug]` public portfolio (slug is `<username>-<short>`, so the link
  includes the creator's name)
- `/r/[token]` tracked pitch link (logs a view, redirects; see §9c)
- API: `/api/auth/[...nextauth]`, `/api/trpc/[trpc]`, `/api/brand-plan/stream`
  (NDJSON token stream for the brand-plan chat), `/api/intros/draft` (NDJSON
  warm-intro research steps + draft), `/api/upload` (saves to
  `public/uploads`, 25 MB limit, images/pdf/mp4)

## 14. Env & secrets

`.env` is gitignored; keep `.env.example` current.
```
AUTH_SECRET=            # next-auth secret
DATABASE_URL="file:./db.sqlite"
EXTRACTOR_BASE_URL=     # OpenAI-compatible endpoint (OpenCode Go)
EXTRACTOR_API_KEY=      # must be valid; expired => degraded scraping
EXTRACTOR_MODEL=        # e.g. deepseek-v4.1-flash
SCRAPECREATORS_API_KEY= # primary TikTok scraper (https://scrapecreators.com)
SITE_URL=               # optional public origin for og:image URLs (default http://localhost:3000)
CHROME_PATH=            # website scraper browser; macOS: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
```

**macOS setup:** pnpm comes from `corepack enable` (pinned by `packageManager`).
Install Bun with `curl -fsSL https://bun.sh/install | bash` (Homebrew's tap
may fail if Xcode CLT is outdated). Use `pnpm prisma migrate deploy` to create
the DB without triggering the live-scraping seed. IG/TikTok scraping also needs
the `browse` MCP server in `~/.config/opencode/opencode.json` (per machine, not
in the repo); without it the seed still succeeds but those scrapes degrade.

## 15. TypeScript config quirks (deliberate)

- `checkJs: false` — otherwise `tsc` descends into `@opencode` `.js` internals and
  errors (TS7016/TS2867 `Bun`). Project code is still TS.
- `noUncheckedIndexedAccess: false` — originally for the (now removed)
  vendored LiquiKit code. Re-enabling it is possible but will surface
  `possibly undefined` errors in app code; fix those first.
- Gate is `pnpm typecheck` (`tsc --noEmit`). Avoid `next build` during dev.

## 16. Commands

| Command | Notes |
|---|---|
| `pnpm dev` | `bun --bun next dev --turbo` (Bun required) |
| `pnpm start` | `bun --bun next start` |
| `pnpm typecheck` | the gate |
| `pnpm db:seed` | `bun prisma/seed.ts` (offline: @naveini + followers from `prisma/data/` snapshots) |
| `bun scripts/creator-snapshot.ts [handle]` | refresh @naveini's seed snapshot by live scrape (`--from-db` exports the DB instead, no credits) |
| `pnpm discover:local [city]` | OSM + UGC check + snapshot (`--limit N --force --import --phones --thumbs`) |
| `pnpm sync:followers <username>` | import a creator's TikTok followers, report warm-intro matches, write the seed snapshot (`--pages N`, `--export`, `--import`) |
| `pnpm db:reset` | migrate reset + seed |
| `bun scripts/landing-media.ts` | refresh the landing page's real TikTok covers/avatar (@naveini) |
| `pnpm ocr:captions` | backfill empty snapshot captions by having a vision model read the cover frames (`--dry-run`, `--frames N`, `--model`, `--only`) |
| `bun prisma/sample-pitches.ts` | no-op on the current seed (targets the removed `ygk`); kept for re-adding demo pitches |
| `bun scripts/compact-cache.ts` | shrink `prisma/db.sqlite` before committing it (stop `pnpm dev` first) |
| `bun prisma/sample-portfolio.ts` | no-op on the current seed (targets the removed `demo`); the `/p/demo-sample` link hides |
| `pnpm prisma migrate dev --name x` | additive migrations |
| `pnpm prisma studio` | inspect SQLite |
| `DEBUG_PRISMA=1 pnpm dev` | log SQL |
| `docker compose up -d --build` | build + run the container (host `:5002` → internal `:5002`; SQLite + uploads persist on named volumes; Cloudflare Tunnel fronts `https://creatorcircle.space`) |

## 17. Known gotchas / landmines

- **`sessions.generate` ≠ full agent turn.** See §8. Use `runAgentPrompt`.
- **Bun is mandatory** for scraper/seed/dev. Node-only runs fail on the SDK.
- **Expired OpenCode key** looks like "degraded scrape", not an exception.
- **`pkill -f "something"` can match your own shell command** and kill it
  (we've done it). Use bracketed patterns like `pkill -f "[d]ebug-agent"` or
  kill by PID.
- **`tail -n` buffers** piped long-running output; you won't see progress until
  exit. Run directly to watch the seed.
- **IG/TikTok will hit login walls / bot checks.** Decay to manual entry is by
  design.
- **HEIC covers on macOS**: `media.ts` falls back to macOS `sips` when
  ImageMagick/ffmpeg aren't installed (they weren't on the dev Mac, which
  left a broken `.heic` thumbnail in the Videos tab).
- **Thumbnail URLs from IG/TikTok CDNs can expire.** For durable thumbnails,
  upload the image or generate a poster frame.
- The landing page links a **sample portfolio** at `/p/demo-sample`
  (`SAMPLE_PORTFOLIO_SLUG` in `src/lib/sample.ts`). It used to be created by
  `prisma/sample-portfolio.ts` during the seed; the seed no longer creates fake
  creators, so it normally does not exist. The link hides itself when that row
  is missing, so there is never a broken link.
- The portfolio public URL is `/p/<username>-<short>`, not `/<name>/<slug>`
  (safer routing vs. catching auth routes).
- **Ad-hoc Bun scripts that call `runAgentPrompt*` keep the process alive** —
  the embedded OpenCode host holds event-loop handles. Call
  `closeOpenCodeHost()` (from the client) or `process.exit()` when the script is
  done. `prisma/seed.ts` does this in its `finally` (bounded 2s close + exit) so
  `pnpm db:seed` terminates; it also streams `onProgress` scrape steps.
- **Restart `pnpm dev` after `prisma migrate deploy|reset` / re-seeding.** A dev
  server started before the DB was (re)created keeps a stale SQLite handle;
  writes then fail with `attempt to write a readonly database`
  (`SQLITE_READONLY`, extended code 1032) even though the file is writable. A
  fresh process writes normally — restart the server (and hard-refresh the
  browser) to clear it.
- `public/uploads/*` are runtime files — don't commit them (`.gitkeep` only).
- **`next build` lints by design**, but the project's gate is `pnpm typecheck`.
  The strict ESLint config flags many pre-existing style rules (`prefer-nullish-coalescing`,
  `no-unnecessary-type-assertion`, …), so a bare `pnpm build` fails on them. The
  fix is already in `next.config.js` (`eslint.ignoreDuringBuilds: true`); type
  checking still runs during `next build`.

## 17b. Deployment (Docker)

Containerised deploy lives in `Dockerfile`, `docker/entrypoint.sh`,
`docker-compose.yml` and `.dockerignore`. `docker compose up -d --build` builds
and runs it; it publishes host **5002** → container **5002** and is set up for
the Cloudflare Tunnel serving **https://creatorcircle.space** (Cloudflare
terminates TLS, so the origin is plain HTTP on `localhost:5002`; override the
host port with `APP_PORT`). `docker-compose.yml` loads runtime secrets via
`env_file: .env`.

- **Runtime is Bun, build/tooling is Node.** The image is `node:22-bookworm-slim`
  (Debian, *not* Alpine — Prisma's engines need glibc/OpenSSL) with `pnpm@10.28.0`
  for `install` / `next build` / `prisma migrate deploy`, and **Bun 1.3.10**
  installed for `next start` (`bun --bun next start`). Bun is mandatory because
  `@opencode/sdk` uses `await using` (see §3).
- **Three stages:** `deps` (install + `prisma generate`) → `builder`
  (`next build` with `SKIP_ENV_VALIDATION=1`, `DATABASE_URL="file:./db.sqlite"`,
  extracts `prisma/data/seed-tiktok.zip` into `public/seed/tiktok`) → `runner`.
- **The runner ships more than `.next`:** `node_modules` (incl. the `prisma` CLI
  devDep used for migrations), `generated/` (Prisma client + query engine),
  `prisma/` (schema + migrations for `migrate deploy` + `data/` snapshots the
  discovery job reads/writes), `opencode.json`, `next.config.js`, and **all of
  `src/`** — `next.config.js` imports `./src/env.js` and `brand-plan.ts` reads
  `src/server/agents/brand-plan.md` from disk at boot. Chromium is installed and
  wired with `CHROME_PATH=/usr/bin/chromium` for the website scraper (the launch
  args already pass `--no-sandbox`).
- **Persistence (do not nuke on deploy):** the SQLite DB is at
  `/data/db.sqlite` (`DATABASE_URL="file:/data/db.sqlite"`) on the `app_data`
  volume (explicit name `creatorcircle_data`). `docker/entrypoint.sh` copies the
  committed `prisma/db.sqlite` into the volume **only when it is missing** (first
  boot), then runs `prisma migrate deploy` every boot (idempotent; applies future
  migrations). Creator uploads persist on the `app_uploads` volume (explicit name
  `creatorcircle_uploads`) at `public/uploads`. Redeploys swap the image and
  leave both volumes intact. Keep the compose volume **keys** stable (Coolify
  derives its prefixed names from them) and never run `docker compose down -v`.
- **Env:** `AUTH_SECRET` is required in production (`openssl rand -base64 32`);
  `EXTRACTOR_*` and `SCRAPECREATORS_API_KEY` are optional (AI features and
  TikTok scraping degrade gracefully). `docker-compose.yml` loads them via
  `env_file: .env`; `.env` is **not** copied into the image (`.dockerignore`).
  `SITE_URL` defaults to `https://creatorcircle.space` (used for absolute
  `og:image` / canonical URLs) and `CHROME_PATH=/usr/bin/chromium` points at the
  in-image Chromium.
- `.dockerignore` keeps `node_modules`, `.next`, `.env*`, `generated`, runtime
  uploads, extracted seed covers, `*.tsbuildinfo` and `.git` out of the build
  context. `prisma/db.sqlite` is intentionally **not** ignored — it is the
  first-boot starter DB.

## 18. Standing instructions (keep doing these)

1. **Update AGENTS.md** whenever architecture/quirks/commands change (and add a
   Changelog line). This is a standing reminder to yourself.
2. Run `pnpm typecheck` before declaring work done. Do **not** hammer builds.
3. Anything touching the scraper / OpenCode client runs under **Bun**.
4. Keep scrapers **degrading gracefully**; never let a live-scrape failure break
   onboarding or the seed.
5. Schema changes: additive + `prisma migrate dev`; never edit applied migrations.
6. Never commit `.env` or secrets. Use `{env:...}` in `opencode.json`.
7. New user-facing lists should cap/summarize sensibly (e.g. 10 latest videos)
   and prefer thumbnails over loading media.
8. Preserve the light theme + exact palette; use Tailwind v4 `bg-linear-*`.
9. Prefer existing patterns (tRPC router per domain, Zod inputs, `ctx.db`,
   `Card`/`BrutalButton`/loaders) over new abstractions.

## 19. Changelog (append here)

- 2026-12-05 — Initial AGENTS.md. Captures Bun/OpenCode quirks, schema/JSON
  strategy, scraper + job worker behaviour, LiquiKit/theme rules, auth, routes,
  TS config trade-offs, gotchas.
- 2026-12-05 — Added `PortfolioItem.thumbnailUrl`; scrapers capture 10 latest
  videos + thumbnail; portfolio renders thumbnails instead of loading video;
  `runAgentPrompt` switched to prompt → wait → context.
- 2026-12-05 — Glass-first + neobrutalist design system: new `src/components/ui/`
  primitives (`GlassCard`, `BrutalButton`, `Badge`, `SectionHeading`), brutalist
  tokens/hard shadows/chunky radii in globals.css, flat cream + blueprint-grid
  body, and refactored landing/auth/dashboard/intros/portfolio/business/public
  portfolio surfaces. Documented LiquiKit's unlayered-CSS precedence quirk.
- 2026-12-05 — Replaced the single-page creator/business onboarding forms with
  a shared 5-step wizard (`src/components/onboarding/wizard.tsx`: progress bar,
  numbered indicator, per-step validation + progressive persistence). Creator
  steps: handle/socials → social prefill → portfolio → questionnaire → review.
  Business steps: info/URLs → enrich → questions → budget → review. Answers are
  deduped against fresh `getProfile` before `addAnswer`; wizard uses
  `GlassCard`/`BrutalButton`/`Badge` + shared field consts.
- 2026-12-05 — Live scrape/discovery progress. Added
  `runAgentPromptStream` (polls `sessions.context()` ~1s, friendly tool labels +
  narration, `AgentTimeoutError.partialText`), threaded `onProgress` through
  `ScraperService` with partial-result recovery, added nullable `Job.progress`
  (migration `20261205150231_job_progress`) + `parseJobProgress`, throttled
  progress persistence in the worker (`handler(payload, { jobId, onProgress })`,
  summary streams too, ranking emits synthetic steps), exposed parsed steps via
  `business.discoveryStatus`, and added a live "Discovery progress" timeline to
  the business dashboard.
- 2026-12-05 — Creators are now **TikTok-first**. Creator onboarding drops the
  Instagram field and Instagram prefill; Step 1 requires a TikTok handle, Step 2
  ("Import from TikTok") scrapes the profile and auto-imports the latest videos
  as `PortfolioItem`s via the new `creator.importPortfolioItems` bulk mutation
  (dedupes by URL). `creator.previewSocial` is TikTok-only, `creator.updateProfile`
  no longer takes `handleIg`, the creator dashboard gates on `handleTiktok`, and
  public/generated portfolios prefer the TikTok handle. Business-side Instagram
  scraping is unchanged; warm-intro mutuals (`connection`) were left as-is. The
  demo seed now seeds creators TikTok-only (static creators + the scraped
  `@naveini` profile via TikTok); businesses keep their Instagram handles.
- 2026-12-05 — **TikTok scraping now uses the ScrapeCreators API** instead of
  the browser agent (which timed out at 120s on the flash model).
  `src/server/scrape/tiktok-api.ts` calls
  `GET /v3/tiktok/profile/videos` (`x-api-key: SCRAPECREATORS_API_KEY`),
  maps `aweme_list[]` to posts + profile fields, and degrades on any error.
  `tiktok()` uses the API when the key is set, else falls back to the agent
  (`SOCIAL_TIMEOUT_MS` raised to 240s). Added the key to `.env.example`; the
  seed streams scrape steps and exits cleanly (closes the OpenCode host).
- 2026-12-05 — TikTok cover images are **downloaded to `public/uploads`** during
  scraping (`src/server/scrape/media.ts`, `tiktok-<aweme_id>.<ext>`, idempotent),
  converted HEIC→JPEG via ImageMagick with an `ffmpeg` fallback, so portfolio
  thumbnails no longer expire with the CDN URL. `importPortfolioItems` refreshes
  stale thumbnails on re-import; failures fall back to the remote URL.
- 2026-12-05 — Documented macOS local setup (corepack pnpm, Bun installer,
  `CHROME_PATH`, per-machine `browse` MCP) and added `CHROME_PATH` to
  `.env.example`.
- 2026-12-05 — Creator Circle brand kit in `public/brand/`: logo SVGs (mark,
  lockups, wordmark, app icons, favicon, avatar), animated pitch intro
  (`intro.html`), and CSS loaders (`public/brand/loaders/`: `loaders.css`,
  demo `index.html`, `README.md` on wiring them into the app). Source designs
  live in the Figma file's Creator Circle sections.

- 2026-12-05 — Creator editing no longer replays onboarding: creators with a
  TikTok handle are redirected from `/creator/onboarding` to a new
  `/creator/profile` editor (details + video grid + TikTok import). Added a
  "Personal Brand Plan" section: `CreatorProfile.brandPlan` +
  `brandPlanChat` / `generateBrandPlan` (LLM coach + summary) and
  `updateBrandPlan`, rendered on the public portfolio.
- 2026-12-05 — Reworked the Personal Brand Plan into a **single Claude-style
  coach chat** (agent "Nova"): the agent proposes the plan inside
  `<plan>...</plan>` and the creator approves it to save — no separate
  generate/revise bots and no creator-facing agent settings. Instructions are
  **developer-authored in code** (`BRAND_PLAN_AGENT`). Dropped the agent-config
  columns (migration `20261205162606_drop_brand_plan_agent_fields`). Redesigned
  `/creator/profile` into 3 big tabs: **Details · Videos · Business Plan**.

- 2026-12-05 — Brand-plan chat now **streams token-by-token**:
  `runAgentPromptTextStream` consumes the host's `events.subscribe()` async
  iterable and forwards `session.text.delta` (the `sessions.log` durable stream
  does **not** carry text deltas). New NDJSON route `/api/brand-plan/stream`;
  the chat shows a live bubble and higher-contrast message bubbles. The coach's
  instructions moved out of TS into `src/server/agents/brand-plan.md`, loaded
  once at boot (`instrumentation.ts` → `src/server/agents/brand-plan.ts`) —
  restart the dev server after editing it.
- 2026-12-05 — Rebranded to **Creator Circle** using `public/brand/`: new
  `src/components/brand.tsx`, logo in header + auth pages, landing hero
  lockup + tagline + intro video, "Made with Creator Circle" footer on public
  portfolios, SVG favicon/apple icon/OG metadata, renamed remaining
  "UGC Connections" strings.
- 2026-12-05 — Replaced the landing intro video with an animated CSS hero
  (`BrandHero`): arcs fly in + stamp, mark press + burst, letters drop,
  highlight sweep, ~1.7s, reduced-motion safe.
- 2026-12-05 — Landing UX review fixes: `/sign-up?role=business|creator`
  preselects the role; wrapping/fluid hero wordmark; ink focus ring on
  `BrutalButton`; copy/CTAs visible by ~0.5s (CTAs transform-only); kit logo
  proportions + header lockup; blobs from `lg`; finite staggered float;
  press/ray/stamp tuning; tagline inside the h1. New sections: For creators /
  For brands, How it works, sample portfolio link (`/p/demo-sample`), FAQ.
  Share card `opengraph-image.tsx` + `SITE_URL` metadataBase.
- 2026-12-05 — Local business discovery for creators without warm intros
  (Kingston, ON first): `LocalBusiness` + `ScrapeCache` models (migration
  `local_business_discovery`), OSM Overpass discovery with mirror rotation,
  ScrapeCreators UGC check (IG profile, TikTok search, Google handle
  lookup), DB response cache + throttle/backoff,
  `DISCOVER_LOCAL_BUSINESSES` job auto-enqueued when a creator sets a
  supported city, `creator.localBusinesses` recommendations + dashboard panel,
  `pnpm discover:local` + committed snapshot loaded by the seed, `ygk` demo
  creator. Then: focused on food (cafes/desserts/restaurants), chain
  denylist, verified handle resolution, LLM creator classification, dropped
  IG tagged-posts. Kingston snapshot: 176 food businesses, 13 cafes checked,
  4 with several creator posts. Verified OpenCode works on macOS (agent has
  `websearch`/`webfetch`; no `browse` MCP configured on this machine).

- 2026-12-05 — Agent/chat responses now **render Markdown** via
  `src/components/ui/markdown.tsx` (`react-markdown` + `remark-gfm`, no raw
  HTML). Applied to the brand-plan chat (streaming bubble, proposed + saved
  plan) and the public portfolio's Personal Brand Plan; the coach prompt may now
  use bold/lists/links.
- 2026-12-05 — Creator videos for local businesses: durable evidence
  thumbnails in `public/ugc/` (480px JPEG), embedded TikTok/IG player modal,
  video strips on the local-brands cards + `/creator/local-brands/[id]` grid,
  on-platform portfolio videos matched to businesses, city inferred from
  caption hashtags, `sips` HEIC fallback, `discover:local --thumbs`.
- 2026-12-05 — Creator dashboard restructured around the three brand paths
  (warm intros / local brands / on Creator Circle) with tab counts, pitch-kit
  side column and a conditional setup strip; added `creator.platformBrands`.

- 2026-12-05 — Local brands tab: location picker, restaurant/cafe search,
  category filters with counts, "Show more" paging, badges for unchecked
  spots (shared `statusBadge`, also on the detail page).
- 2026-12-05 — Added downtown Toronto (`toronto-on`): 1,844 food spots,
  60 cafes UGC-checked (29 confirmed + 19 likely). Kingston: 70 more spots
  checked, 20 recommendable. Snapshots in `prisma/data/` (Toronto ~1.3 MB).
  Collab posts with several co-authors are shown once (`businessVideos`
  merges evidence by URL); restaurants in Toronto are still unchecked —
  run `pnpm discover:local toronto-on --limit N` to check more.
- 2026-12-05 — Seed treats city snapshots as the source of truth: replace
  per city instead of upsert, `id` added to snapshots, bulk insert.

- 2026-12-05 — Hero animation shortened to ~0.75s: kept arc fly-in/stamp,
  press, letter drop and highlight sweep; dropped the burst rays, badge drop
  and blob float (blobs just pop in).
- 2026-12-05 — Page-by-page brand pass: per-page titles everywhere
  (+ portfolio `generateMetadata`), branded 404/error pages, shared
  `ui/field.ts` form styles, palette snow/chunky panels, stale Instagram
  import copy removed from intros.
- 2026-12-05 — Landing page scroll motion modelled on stan.store's patterns:
  hero phone + floating cards (idle bob, layered parallax), "circle → warm
  intros" conveyor/spark diagram, sticky 3-step "How it works" scrollytelling
  with phone screen swaps, scroll-swung portfolio fan, Nova coach chat demo,
  and scroll reveals on cards/FAQ/CTA (`src/components/landing/`). Reduced
  motion and no-JS get the full static page.
- 2026-12-05 — Landing v2: moved compositions away from stan.store (TikTok →
  portfolio hero, orbit of mutuals, split pinned steps, sliding portfolio
  deck, chat on the left) and switched screens to real TikTok media via
  `scripts/landing-media.ts` → `public/landing/tiktok/` + `tiktok-media.json`.
- 2026-12-05 — **Glass theme removed.** Deleted LiquiKit (+ `@base-ui/react`,
  `motion`, `components.json`), `GlassProvider`, `GlassCard`, `glass-surface`
  and `--glass-accent`; added the flat `Card` primitive and swapped every
  surface to it; cleaned leftover `bg-white/80` / `rounded-xl` panels;
  Badge tone `glass` → `snow`. **Wired the brand loaders** everywhere:
  `src/styles/loaders.css` + `ui/loaders.tsx`, root `loading.tsx`, busy
  `BrutalButton`s, skeleton lists, scrape progress for TikTok imports and
  discovery, thinking blocks for portfolio generation and Nova. Renamed the
  hero's animation classes to `cc-hero-*`.
- 2026-12-05 — **Creators-only.** Businesses no longer use the platform:
  removed `/business` + onboarding, the business router and components, the
  "On Creator Circle" dashboard tab (`creator.platformBrands`),
  business-targeted portfolios (`portfolio.listBusinesses` /
  `generateForBusiness`), the `SUMMARIZE_BUSINESS` / `GENERATE_MATCHES` jobs
  and `businessSummarySchema`. Sign-up has no role picker; sign-in requires a
  creator profile; the session has no role. Landing copy speaks to creators
  only. Migration `creators_only` deletes business users and drops
  `BusinessProfile`, `BusinessAnswer`, `Match`, `DynamicPortfolio.businessId`
  and `User.role`; the seed no longer creates `brand`/`pulsefit`/`glowspa`.
- 2026-12-05 — **UI polish pass.** How it works: dots no longer go
  see-through or drift off the rail, and the rail fills dot-to-dot per step.
  Every button/CTA is Title Case. Global balanced/pretty text wrapping, a
  consistent "Meet Nova" kicker, and curly FAQ quotes. App: first-name greeting,
  "Brand Plan" tab, intros show Recent/Past and real-case handles, local
  brands hide scan diagnostics and say "Café", editor labels are title case,
  new portfolios skip an unknown Reach section, auth pages drop the duplicate
  logo, and sign-up saves the display name so onboarding prefills it.
- 2026-12-05 — **Cold pitches to local brands.** `Pitch` + `PitchView`
  (migration `local_brand_pitches`), `pitch` router, contact-email lookup
  (website → TikTok bio → Google), AI-drafted pitches/follow-ups with a
  `{link}` placeholder, tracked `/r/<token>` link with view counting, status
  pipeline with follow-up recommendations, posted videos → `KnownDeal`.
  UI: `PitchComposer` on the brand page (warm intro first), a "Your pitches"
  tab on `/creator`, pitch badges on local-brand cards. Tailored portfolios
  are left to the portfolio work (`Pitch.linkUrl` hook).
- 2026-12-05 — Pitches: website scan follows real contact links and decodes
  Cloudflare emails; Instagram `business_email` tested and ruled out. Added a
  contact-form channel, then removed it on request. **Phone channel**
  (`LocalBusiness.phone` from OSM, backfilled into both snapshots via
  `discover:local --phones`; `tel:` links; Google) with AI call scripts, plus
  an always-present Google Maps fallback so every business is reachable.
  Google emails are name-matched to drop other businesses' addresses. Seed
  adds demo pitches for `ygk` (`prisma/sample-pitches.ts`).

- 2026-12-05 — Merged the portfolio-builder branch into main (creators-only +
  flat theme). Three templates (`classic`/`studio`/`editorial`) with
  `PortfolioView`, Google Fonts + palettes, the guided `/creator/portfolios/new`
  flow (business target from `LocalBusiness`, recommendations, search, selectable
  grid, "View more"), a shared `VideoPicker`, cached TikTok stats (per video +
  account totals, compact-formatted), the Desktop/Mobile preview toggle, and the
  header hidden on `/p/*`. Braille: charts/Performance are hidden site-wide for
  now. Business-account targeting was dropped with the creators-only pivot
  (`portfolio.brandTargets` now lists off-platform `LocalBusiness` rows).
- 2026-12-05 — **Shared DB fixes.** `prisma/db.sqlite` is now committed.
  ScrapeCreators responses are cached as only the fields we read (`scGet`
  takes the endpoint schema; raw TikTok searches were ~325 KB each), plus
  `scripts/compact-cache.ts` to compact existing rows: 67 MB → 9 MB. The
  `jwt` callback signs out sessions whose user no longer exists, and seeded
  users get stable ids, fixing `pitch.forBusiness` "Creator profile not
  found" after a re-seed.
- 2026-12-05 — Warm intros from **TikTok followers** (§9d): following lists
  aren't readable, so we import followers via ScrapeCreators and match them
  against `KnownDeal` creators. `Connection.followsYou` (migration
  `connection_follows_you`), `SYNC_TIKTOK_FOLLOWERS` job, `FollowerSync` card,
  `pnpm sync:followers`. Followers are snapshotted to
  `prisma/data/tiktok-followers.<handle>.json` and loaded by the seed.
- 2026-12-05 — Warm intro messages are **agent-written** (§9e): research the
  person's TikTok, their video about the brand and common ground, then draft a
  personal DM with "Based on" hooks. `POST /api/intros/draft` (NDJSON steps),
  `IntroDraft` component replaces the template on all intro surfaces,
  `tiktokProfileFeed` (cached), drafts cached 30d.
- 2026-12-05 — **Seeding no longer scrapes TikTok.** @naveini's profile,
  stats and 10 videos come from `prisma/data/tiktok-creator.naveini.json`
  with covers in committed `public/seed/tiktok/` (`prisma/creator-snapshot.ts`,
  `scripts/creator-snapshot.ts`). Before this, a degraded scrape re-seeded
  naveini with placeholder data (no followers) and the committed DB pointed
  at uncommitted `/uploads` covers. Dashboard counts say "connections"
  (followers + mutuals) instead of calling all 7,673 followers mutuals.
- 2026-12-05 — **De-template UI pass.** Landing: no hero chip, no parallax
  blocks/blobs/float/wobble, no section kickers, no "What you get" triad; the
  only scroll motion is the pinned steps (+ orbit/deck `data-progress`), and
  `data-reveal` is limited to the brand-plan chat bubbles. Hero keeps its
  load-in. `SectionHeading` has no `eyebrow` prop; `Badge` is flat (no shadow,
  sentence case); `BrutalButton` sm/md are 44px on mobile; one focus language
  everywhere (`focus-visible:outline-3 outline-offset-2 outline-ink`); all forms
  use `fieldClass`/`labelClass` from `src/components/ui/field.ts`. New shared
  pieces: `creator/tab-strip.tsx` (`TabStrip`), `creator/copy-button.tsx`
  (`CopyButton`/`useCopy`), `portfolio/device-toggle.tsx`. Unicode glyph icons
  replaced by inline SVGs. The "Nova" persona is gone from user-facing copy
  (still the internal agent name in `server/agents/brand-plan.ts`). New
  portfolios default to the `cool_sky` palette + Geist; the legacy `figma`
  palette key was recolored off violet. `BrandMessage` takes an optional `meta`
  slot instead of an eyebrow. Loader scale/skeleton overrides live in the
  globals.css "Loader tweaks" block (loaders.css stays verbatim).
- 2026-12-05 — **Detail pass.** Committed the real @naveini landing media
  (the manifest had shipped empty). Hero arrowhead follows the curve;
  How it works steps never shift sideways; mock labels are sentence case.
  FAQ follows stan.store's structure (centered column, divider rows).
  Page widths match the header (`max-w-6xl`); `SiteHeaderGate` sets
  `data-wide` on `/creator/portfolios/*` so the header widens to the
  1400px builder/editor. Portfolio Reach lines never show "—"
  placeholders (`cleanStatsSection` in `portfolio-view.tsx`). Intro
  messages greet by first name. **Dev gotcha:** after big edits Turbopack
  can serve stale server HTML for some routes (hydration mismatch, "N
  Issues" badge); restart `pnpm dev`.
- 2026-12-05 — Intro cards show the person's **video about the brand** and
  the brand's "Known for" tags (agent-written brief via
  `connection.brandBrief`, also fed to the intro writer). Trimmed to brand ·
  known for · video · message after feedback; one "Copy & Open Their TikTok"
  action. Intros are pre-written on view, queued 3 at a time.
- 2026-12-05 — **Curated intro ranking** (§9e): background agent ranks intros
  by content similarity, brand fit, deal quality and whether the brand is
  open, with a one-line reason per card; cached per candidate set. Skipped
  intros are hidden; top picks get a green #recommended sticker.
- 2026-12-05 — Ranking hides off-niche intros (`similar: "no"` or a
  mismatch reason is a forced skip; cache `intro-rank:v4`).
- 2026-12-05 — Intro rankings cached in memory instead of `ScrapeCache`,
  keyed on the profile fields the ranker reads, so loads don't re-rank.
- 2026-12-05 — Intros load all at once: same-size skeletons
  (`creator/intro-skeletons.tsx`, `cc-skeleton--free` in globals.css) until
  follower status, mutuals and suggestions are all in (and while the first
  ranking runs); `/creator/intros/loading.tsx` and the dashboard's no-tab
  state use the same stacked skeleton (no 2-up grid). Cached "Known for" tags
  come with `connection.suggestions` (`knownFor`). Intro textarea focus is a
  sky hard shadow, not the outline (it drew a double border).
- 2026-12-05 — Intro cards: name/@handle title + subtitle on the video tile
  (long handles truncate), message box aligned with the tile, Copy left /
  Rewrite right.
- 2026-12-05 — Header shows a profile chip (gold initial + first name from
  `CreatorProfile.name`, links to `/creator/profile`, ghost `BrutalButton`)
  instead of the bare account name.
- 2026-12-05 — **Landing: local brands.** New "Local Brands That Already
  Work with Creators" section (`landing/local-scan.tsx`) explains discovery:
  map every food spot, check who already posts with creators (IG collabs,
  TikToks naming them, paid partnerships), then contact + drafted pitch.
  Live counts (spots mapped / already work with creators / cities) come from
  `LocalBusiness`. Hero line, step 2 and FAQ now cover both ways in. The
  section is pinned scrollytelling: the map pans between three spots.

- 2026-12-05 — **Simplified 3-step onboarding** (`/creator/onboarding`):
  TikTok handle → preferred name (+ optional Kingston/Toronto city) → Nova plan
  chat. Entering a handle saves it, seeds the profile from a fast `bioOnly`
  TikTok fetch, and queues a new `IMPORT_TIKTOK_VIDEOS` job that imports the
  latest 100 videos; the form polls `creator.tiktokImportStatus` for a live
  strip. Finishing is gated on a saved plan *and* a successful import (a failed
  job offers a retry; the handler throws when nothing imported). Onboarding
  "done" is inferred from `handleTiktok && brandPlan` (no schema flag), and the
  seed now gives demo creators a short `brandPlan` so they skip the funnel. The
  old manual portfolio/questionnaire/city/niche steps are gone (bio/stats come
  from TikTok; city stays optional/inferred). Nova's prompt was rewritten to
  answer in 1-3 sentences, push for a plan by turn 5, and lead with one
  vertical/community plus community- and growth-focused sections; the plan chat
  now also gets `city` as context. Import logic extracted to
  `src/server/scrape/import-videos.ts` (shared by the mutation and the worker).
- 2026-12-05 — **Seed is now naveini-only.** Removed the fake demo creators
  (`demo`, `ygk`, `jordan`, `priya`, `leo`), the hardcoded fake `KnownDeal`s
  (`@verdetacos`, `@pulsefitatx`, `@glowspa`), the demo mutual connections, and
  the `sample-pitches` / `sample-portfolio` seed calls. `db:seed` now creates
  one user (`naveini`, snapshot-backed), then loads the real OSM local-business
  snapshots and `naveini`'s follower snapshot. The sample scripts still exist but
  no-op because their target users are gone; the `/p/demo-sample` link hides
  itself.
- 2026-12-05 — **Brand-plan recommendations.** The local-brands default feed
  now also includes businesses that keyword-match the creator's Personal Brand
  Plan, even with no UGC video history (`NONE_FOUND` / `UNCHECKED`). New
  `src/server/discovery/brand-plan.ts` does pure in-memory keyword matching
  (vertical + "Yes:" bullets → specific `cafe`/`dessert` categories + name
  tokens; the broad `food` bucket is never category-matched, so food wording
  only counts via names). "No:" bullets exclude the same way. No model or
  network, so it stays fast; `planFit` adds `+0.2` to the sort score (below
  platform videos/mutuals) and no UI badge is shown. No-op when `brandPlan` is
  null.
- 2026-12-05 — **Auto-generated brand portfolio per pitch.** `pitch.create`
  now enqueues a `GENERATE_PITCH_PORTFOLIO` job (`src/server/pitches/portfolio.ts`)
  that builds a portfolio tailored to the business (deterministic video
  selection via the new shared `src/lib/portfolio-recommend.ts`, Studio
  template + Grape palette) and sets `Pitch.linkUrl` to `/p/<slug>`, so the
  tracked `{link}` opens it. Added `Pitch.portfolioId` + `portfolioStatus`
  (migration `pitch_portfolio`), a `pitch.generatePortfolio` retry/refresh
  mutation that updates the same row in place, and a build/preview/edit card
  in the composer that polls while generating. Portfolio creation was extracted
  from `portfolio.create` into `src/server/portfolio/generate.ts` so the job
  and the guided builder share one code path. No model/network.
- 2026-12-05 — **Auto pitch portfolios are titled with the creator's TikTok
  handle** (`@naveini`, not "For <brand>" or the display name), so the public
  hero shows their TikTok identity; the brand tailoring stays in the About
  copy. `createTailoredPortfolio`'s default title is now
  `handleTiktok → handleIg → name → user.name → username`, handles normalized
  to `@name`.
- 2026-12-05 — **Agentic video selection for pitch portfolios** (like the
  warm-intro draft). `src/server/pitches/select-videos.ts` sends the creator's
  video captions/tags (business mentions first, ≤60) to the model to pick the
  4-6 clips that best fit the brand; falls back to `recommendIds` when the model
  is unavailable, so it never fails. Steps go to `Job.progress`; added
  `Pitch.portfolioJobId` (migration `pitch_portfolio_job`) and a
  `pitch.portfolioProgress` query so the composer shows a live status list
  while `GENERATING`.
- 2026-12-05 — **Real TikTok import progress bar.** `JobProgressStep` gained
  optional `done`/`total`; `fetchTikTokProfileVideos` reports the cover
  download count as each finishes, so `ScrapeProgress` fills a determinate bar
  and shows "X / Y videos" (actual count, not a fixed 100). The profile
  editor's "Import from TikTok" no longer runs a blocking scrape in the
  mutation: the new `creator.importTikTok` saves the handle + enqueues
  `IMPORT_TIKTOK_VIDEOS`, and the editor polls `tiktokImportStatus` (same as
  onboarding) to watch it live.
- 2026-12-05 — **Seed covers ship as a zip.** `public/seed/tiktok/` is now
  gitignored; the covers are committed as `prisma/data/seed-tiktok.zip`, which
  `pnpm db:seed` extracts (`ensureSeedCovers`, idempotent, system `unzip`) and
  `saveCreatorSnapshot` / `scripts/creator-snapshot.ts` re-zip on refresh
  (system `zip`). Added `scripts/ocr-captions.ts` (`pnpm ocr:captions`) to
  backfill empty snapshot captions: it extracts the dynamic-cover frames with
  ImageMagick and has a vision model (`minimax-m4` by default) transcribe them
  through the OpenCode Go endpoint the app already uses (`EXTRACTOR_BASE_URL` +
  `EXTRACTOR_API_KEY`, with the host session id as `x-opencode-session`). Plain
  OCR was not good enough on the ~248x330 covers. Runs under Bun. Merged
  `origin/main` (de-template UI + curated intro ranking) into the local
  pitch-portfolio work: kept the onboarding
  wizard, pitch portfolios and brand-plan matching, adopted the shared
  `SectionHeading` (no `eyebrow`)/`field`/`Badge` primitives, and regenerated
  `db.sqlite`.
- 2026-12-05 — **Seed never touches the TikTok API.** `scrapeProfiles()` in
  `prisma/seed.ts` only loads `prisma/data/tiktok-creator.naveini.json` (the
  `scraperService` import and the live-scrape fallback are commented out); a
  missing/invalid snapshot throws with the refresh command instead of
  re-seeding placeholder data. The seed now imports **every** video in the
  snapshot (the old `slice(0, 10)` cap is gone), so a re-seed restores all 100.
- 2026-12-05 — **Hero blocks are back** (user request). The three blocks from
  `public/brand/intro.html` (rose, sky, gold; `HERO_BLOCKS` in
  `src/app/page.tsx`, lg+ only) pop in (`cc-blob`), bob like the intro
  (`cc-blob-float`, `--r` = resting tilt) and drift at their own `--depth` on
  scroll (`cc-parallax`, `data-progress="scroll"` restored in `motion.tsx`).
  Reduced motion turns all three off. Header profile chip is the same 36px
  height as Dashboard/Sign Out; the local brands tab loads with the same two
  stacked skeleton cards as the dashboard (`WarmIntrosFeedSkeleton label`).
- 2026-12-05 — Intro rankings are stored in `ScrapeCache` as well as memory
  (same key, 7 days), so a server restart no longer re-ranks. Verified:
  first load ranked for about 24s, after a restart it loaded in about 3s.
- 2026-12-05 — Added `PLATFORM.md`: a plain-language description of every
  user-facing feature (accounts, onboarding, dashboard, warm intros, local
  brands, pitches, portfolios, profile and brand plan, plus what the product
  intentionally doesn't do), with no file paths, routes or internals. Keep it
  in sync when user-facing features or copy change.
- 2026-12-06 — **Docker deployment.** Added `Dockerfile` (3 stages:
  Node 22 bookworm `deps`/`builder` + Bun 1.3.10 + Chromium `runner`),
  `docker/entrypoint.sh` (first-boot DB copy + `prisma migrate deploy` +
  `bun --bun next start`), `docker-compose.yml` (host `5002` → `5002`,
  `app_data`/`app_uploads` named volumes) and `.dockerignore`. The SQLite DB
  persists at `/data/db.sqlite` on the `app_data` volume so redeploys never
  wipe it. Also set `eslint.ignoreDuringBuilds: true` in `next.config.js`:
  `next build` was failing only on pre-existing ESLint style errors (the gate
  is `pnpm typecheck`), confirmed the production build now passes.
- 2026-12-06 — **Static social share image.** Replaced the dynamic
  `src/app/opengraph-image.tsx` (next/og) with the static `public/brand/meta.png`
  (1920×1080), wired into the root metadata as `openGraph.images` and
  `twitter.images` in `src/app/layout.tsx` (absolute via `metadataBase`/`SITE_URL`).
- 2026-12-06 — **Demo account hint on auth pages.** Added
  `src/components/demo-account-note.tsx` and show it on `/sign-in` and
  `/sign-up` (below the heading), stating the seeded credentials
  (`username: naveini` / `password: demo1234`).
- 2026-12-06 — **Deployment aligned with cardz.events.** `docker-compose.yml`
  now uses `env_file: .env`, publishes host **5002** → container **5002**
  (override with `APP_PORT`), sets `SITE_URL=https://creatorcircle.space` for the
  Cloudflare Tunnel, and gives the volumes explicit names
  (`creatorcircle_data`, `creatorcircle_uploads`) with a Coolify/`down -v` caveat.
- 2026-12-06 — **README rewritten as a real public README.** The old file was a
  product-spec/notes dump ("WHAT YOU HAVE TO DO MR. CLAUDE", Liquid Glass,
  removed demo accounts, live-scraping seed). It now leads with the brand
  header and the live demo link (`https://creatorcircle.space`), then problem,
  solution (warm intros / local brands / pitches), features, stack, accurate
  local setup (Bun, offline snapshot seed, `naveini`/`demo1234`), env table,
  scripts, structure and Docker deploy. AGENTS.md §1 now points at it as the
  public overview.
- 2026-12-06 — **Consistent rubric-grounded intro ranking (v5) + multi-agent
  eval suite (`pnpm eval`).** Replaced free-form 0–100 holistic LLM scoring in
  `src/server/intros/rank.ts` with canonical candidate ordering, discrete
  anchored rubric labels (`contentSimilarity`, `brandFit`, `brandStatus`,
  `skip`), 3-pass parallel majority consensus (`mergeRubricVerdicts`), and
  deterministic `scoreFromRubric` math (expanded `CLOSING_RE` to also catch
  `"currently closed"` / `"preparing to reopen"` on The Shuroop; bumped cache
  key to `v5`; deterministic `id` tie-breaker in `connection.suggestions`).
  Added read-only `src/server/evals/` + `scripts/eval-agents.ts` (`pnpm eval`)
  benchmarking multi-run consistency vs legacy v4 (Kendall's τ 0.777 → 0.850,
  Spearman's ρ 0.916 → 0.983, Top-3 Jaccard 50% → 100%, avg score drift 6.10 →
  3.20 pts, 8/10 intros 0 drift, 100% closing suppression) plus UGC classifier
  (100% F1), brand briefs (5/5), warm intros, cold pitches, and video selector.
  Committed baseline report at `docs/eval-report.json`.

## 20. Open TODOs / next steps

- Durable thumbnails: download/generate poster frames for uploaded videos.
- Instagram data-export importer for mutuals (real follower/following lists).
- Pitches: optional email/TikTok sending connector; contact lookup could also
  read IG bios once Instagram is back.
- Add error/loading/empty states and a mobile pass.
- Optional: real PR flow via git worktrees + subagents for larger waves.
