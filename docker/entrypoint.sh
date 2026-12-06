#!/bin/sh
# Container entrypoint for Creator Circle.
#
# The SQLite database lives on a mounted volume (default /data) so redeploys
# never wipe it. On first boot we seed the volume from the committed starter
# database; every boot then applies any pending migrations (idempotent).
set -e

DATA_DIR="${DATA_DIR:-/data}"
DB_FILE="$DATA_DIR/db.sqlite"

mkdir -p "$DATA_DIR"

if [ ! -f "$DB_FILE" ]; then
  echo "→ Initializing database at $DB_FILE from the committed starter DB…"
  cp /app/prisma/db.sqlite "$DB_FILE"
fi

export DATABASE_URL="file:$DB_FILE"

echo "→ Applying pending database migrations…"
./node_modules/.bin/prisma migrate deploy

echo "→ Starting Creator Circle on :${PORT:-3000}…"
# Bun is required: the OpenCode SDK uses `await using`, which Node cannot parse.
exec bun --bun next start
