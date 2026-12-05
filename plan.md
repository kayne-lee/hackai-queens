# Development Plan

How we build the creator ↔ brand-deal platform described in [README.md](README.md).

- **Stack:** T3 (Next.js App Router, TypeScript, tRPC, Tailwind, NextAuth) + Prisma ORM on SQLite
- **Team:** Pooria, Kayne
- **Approach:** Build a thin foundation together, then split into vertical slices so each person owns features end to end (DB schema → tRPC router → UI).

---

## 1. Tech decisions

| Area | Choice | Notes |
|---|---|---|
| Scaffold | `create-t3-app` (App Router, tRPC, Tailwind, NextAuth, Prisma) | Pick Prisma + SQLite during scaffold |
| Database | SQLite via `libsql` (Turso-compatible) | Local file `db.sqlite` in dev; Turso if we deploy, since serverless hosts can't keep a local SQLite file |
| ORM / migrations | Prisma (`prisma/schema.prisma`) | `prisma migrate dev` for migrations, `prisma db push` only for quick local prototyping. For Turso in production, use the `@prisma/adapter-libsql` driver adapter |
| Auth | NextAuth (Auth.js) | Start with email magic link or Google; one `User` table with a `role` (`creator` / `business`) |
| File uploads | UploadThing (or S3-compatible bucket) | Portfolio PDFs, images, videos. Don't store blobs in SQLite |
| Background jobs | Simple DB-backed job table + polling route at first | Scraping/discovery runs async; upgrade to Inngest/Trigger.dev only if needed |
| AI | Claude API (`claude-sonnet-5-5`) | Summarize business profiles, extract creator niche, score matches, ask follow-up questions |
| Validation | Zod (shared between tRPC inputs and forms) | |
| Hosting | Vercel + Turso | |

---

## 2. Data model (first pass)

```
User            id, name, email, role(creator|business), createdAt
CreatorProfile  userId, handle_ig, handle_tiktok, bio, niche[], city, lat, lng,
                followerCount, avgViews, introAudioUrl
PortfolioItem   id, creatorId, type(video|image|pdf|link), url, title, tags[]
BusinessProfile userId, name, igHandle, tiktokHandle, websiteUrl, mapsUrl,
                category, city, lat, lng, budgetMin, budgetMax, summary(AI)
BusinessAnswer  businessId, question, answer          -- questionnaire Q&A
Connection      creatorId, otherHandle, platform, isMutual   -- from follower import
KnownDeal       businessHandle, creatorHandle, platform, postUrl, seenAt  -- discovered UGC partnerships
Match           id, businessId, creatorId, score, reason, status(suggested|contacted|accepted|declined)
DynamicPortfolio id, creatorId, businessId?, slug, templateId, theme(json), sections(json)
Job             id, type, payload(json), status, result(json), error, createdAt
```

SQLite has no array type: store `niche[]`, `tags[]` as Prisma `Json` fields (supported on SQLite in recent Prisma versions), or as JSON strings if we're on an older version. Same for `theme`, `sections`, `payload`, `result`.

---

## 3. Big risk to settle first: getting social data

The features in the README depend on Instagram/TikTok data. Check this before building on top of it.

- **Follower/following lists (feature 1, mutual connections):** The official Instagram API does **not** expose them, and scraping is against Instagram's Terms of Service and gets accounts blocked. **Plan:** have creators upload their own Instagram data export ("Download your information" → followers/following JSON). We parse it and compute mutuals. It's legitimate and needs no scraping.
- **Business profiles and past UGC partnerships (features 2 and 3):** Use the Instagram Graph API's Business Discovery endpoint for public business/creator accounts, plus the business's website, which we can fetch and summarize with Claude. Find partnerships by looking for tagged creators, `#ad`/`#partner` captions and collab posts.
- **TikTok:** The TikTok Display/Research APIs need app approval. Treat TikTok as manual input (handle + pasted video links) at first.
- **Fallback for demos:** a seed script with realistic fake creators/businesses, so the UI and matching can be built without live APIs.

Write a short spike doc (`docs/social-data.md`) with what actually works before Phase 2.

---

## 4. Phases

### Phase 0: Foundation (together, pair on it)
- [ ] Scaffold with `create-t3-app`, commit, set up ESLint/Prettier
- [ ] Prisma + SQLite config, first migration with `User` (`prisma migrate dev --name init`)
- [ ] NextAuth sign-in, role selection after first login (creator vs business)
- [ ] Base layout, nav, Tailwind theme, shadcn/ui components
- [ ] Seed script (`pnpm db:seed`) with fake creators, businesses, portfolio items
- [ ] `.env.example`, README setup section
- [ ] Social data spike (section 3): **Pooria** looks at Instagram Graph API, **Kayne** at the data export format + TikTok

**Done when:** both devs can clone, `pnpm i && pnpm prisma migrate dev && pnpm db:seed && pnpm dev`, sign in, and pick a role.

### Phase 1: Onboarding (split)
**Kayne, creator onboarding**
- [ ] `CreatorProfile` + `PortfolioItem` schema and `creator` tRPC router
- [ ] Multi-step form: handles, intro, follower/view counts, city
- [ ] Portfolio upload (links, PDFs, images, video URLs)
- [ ] Optional: voice intro recorded in the browser, transcribed

**Pooria, business onboarding**
- [ ] `BusinessProfile` + `BusinessAnswer` schema and `business` tRPC router
- [ ] Form: IG/TikTok/website/Maps URLs, questionnaire, budget
- [ ] Kick off a `Job` that fetches the website/IG and stores an AI `summary`

**Done when:** a creator and a business can each finish onboarding and see a profile page.

### Phase 2: Matching (feature 3, the core loop)
**Pooria**
- [ ] Discovery job: business profile → AI summary of category, content style, past creator partnerships
- [ ] Follow-up questions while discovery runs (chat-style UI that writes to `BusinessAnswer`)

**Kayne**
- [ ] Matching function: filter by distance (lat/lng), then score with Claude on niche fit, content style and budget; store `Match` with a `reason`
- [ ] Business dashboard: ranked creator matches with reasons, "contact" button

Creators already on the platform rank first (README requirement).

**Done when:** a business onboards and gets a ranked, explained list of local creators within ~1 minute.

### Phase 3: UGC Dynamic Portfolio
**Kayne**
- [ ] 2–3 templates; sections stored as JSON so they can be added, removed and reordered
- [ ] Theme editor: preset palettes + custom background/foreground colors
- [ ] Public page at `/{creator-name}/{short-slug}`

**Pooria**
- [ ] "Generate for business X": pick and order the portfolio videos most relevant to that business (AI ranks `PortfolioItem` tags against the business summary)
- [ ] Swap-video UI, share link copy

**Done when:** a creator can generate a portfolio tailored to a business and share a short link.

### Phase 4: Warm intros (features 1 and 2)
**Kayne**
- [ ] Upload + parse Instagram data export → `Connection` rows, compute mutuals

**Pooria**
- [ ] Collect `KnownDeal` rows (business ↔ creator partnerships) from discovery jobs
- [ ] Join: "your mutual @x has worked with Business Y" → suggested intro with a drafted message the creator copies and sends themselves

**Done when:** a creator sees a list of businesses they can reach through a mutual, with an intro message ready to send.

### Phase 5: Polish & ship
- [ ] Empty/loading/error states, mobile layout
- [ ] Deploy to Vercel + Turso, run migrations
- [ ] Demo script + seeded demo accounts

---

## 5. Ownership summary

| Area | Owner |
|---|---|
| Creator onboarding, portfolio upload | Kayne |
| Business onboarding, discovery jobs | Pooria |
| Matching algorithm + business dashboard | Kayne |
| Business follow-up questions | Pooria |
| Dynamic portfolio templates/theme | Kayne |
| Portfolio tailoring per business | Pooria |
| IG export parsing / mutuals | Kayne |
| Known-deals discovery / intro suggestions | Pooria |
| Shared: schema reviews, auth, deploy | Both |

The schema file (`prisma/schema.prisma`) is shared. Announce schema changes and keep migrations small, to avoid merge conflicts.

---

## 6. Working agreement

- **Branches:** `main` is always deployable. Feature branches `kayne/<feature>` / `pooria/<feature>`, small PRs, the other person reviews.
- **Migrations:** commit the migration folders `prisma migrate dev` generates; never edit one that's already merged. If two PRs both add migrations, the second rebases, deletes its own migration, and runs `prisma migrate dev` again.
- **tRPC routers:** one router per domain (`creator`, `business`, `match`, `portfolio`, `connection`) to keep files owned by one person.
- **Secrets:** `.env` never committed; keep `.env.example` current.
- **Sync:** quick check-in at the start of each work session: what's done, what's next, any schema changes.

---

## 7. Open questions

- Hackathon demo only, or ongoing product? This decides how much time goes into real API integrations versus seeded data.
- Do businesses pay or do creators pay? This affects whether we need Stripe at all.
- Is Instagram the only required platform for v1, with TikTok later?
- How do we handle creators contacting businesses: in-app messaging, or just a copied draft message + link?
