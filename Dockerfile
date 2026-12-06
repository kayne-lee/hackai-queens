# syntax=docker/dockerfile:1

# Creator Circle (hackai-queens).
#
# IMPORTANT: the app must run under **Bun** (not Node). `@opencode/sdk` uses
# `await using`, which Node 22 cannot parse (see AGENTS.md §3). Node is still
# used for tooling (pnpm install, `next build`, `prisma migrate deploy`), so this
# image ships both: Node 22 for build/migrations, Bun for `next start`.
#
# Debian (bookworm), not Alpine: Prisma's query/schema engines link against
# glibc + OpenSSL, and Alpine's musl is exactly where they break.

# ---------------------------------------------------------------------------
# deps: install dependencies (incl. dev deps) + generate the Prisma client
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS deps
WORKDIR /app

# Prisma engines need OpenSSL (libssl3); ca-certificates for outbound TLS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Match the pinned packageManager in package.json.
RUN npm install -g pnpm@10.28.0

# `prisma generate` (the root postinstall) reads the datasource URL while it
# loads the schema, so it must resolve even though no DB is opened here.
ENV DATABASE_URL="file:./db.sqlite"

COPY package.json pnpm-lock.yaml .npmrc ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
# builder: compile the Next.js app
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates unzip \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.28.0

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/generated ./generated
COPY . .

# Real secrets are supplied at runtime; skip t3-env validation during build.
# DATABASE_URL points at the committed starter DB copied in with the source.
ENV DATABASE_URL="file:./db.sqlite"
ENV SKIP_ENV_VALIDATION=1
ENV NEXT_TELEMETRY_DISABLED=1

# Seed covers ship as a zip; extract them so portfolio thumbnails resolve at
# runtime (public/seed/tiktok is gitignored).
RUN (unzip -o -q prisma/data/seed-tiktok.zip -d public/seed/tiktok || true)

RUN pnpm build

# ---------------------------------------------------------------------------
# runner: the runtime image (Bun + Node + Chromium)
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner
WORKDIR /app

# Bun is the mandatory runtime. Chromium powers the website scraper; the app
# launches it with --no-sandbox (src/server/scrape/index.ts), so root is fine.
ARG BUN_VERSION=1.3.10
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       openssl ca-certificates curl unzip chromium \
  && rm -rf /var/lib/apt/lists/* \
  && curl -fsSL https://bun.sh/install | bash -s "bun-v${BUN_VERSION}"
ENV PATH="/root/.bun/bin:${PATH}"
ENV CHROME_PATH=/usr/bin/chromium

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# `prisma` CLI is a devDependency but is needed at startup for `migrate deploy`,
# so keep the full node_modules rather than pruning dev deps.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/generated ./generated
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
# prisma/ ships the schema + migrations (migrate deploy) and the city/follower
# snapshots the discovery job reads and writes at runtime.
COPY --from=builder /app/prisma ./prisma
# Loaded at runtime: opencode.json (host config), next.config.js (imports
# ./src/env.js), and src/server/agents/brand-plan.md (read at boot). Shipping
# all of src/ keeps every runtime disk read resolvable.
COPY --from=builder /app/opencode.json ./opencode.json
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.js ./next.config.js
COPY --from=builder /app/src ./src

COPY docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh && mkdir -p /data

EXPOSE 3000
ENTRYPOINT ["./entrypoint.sh"]
