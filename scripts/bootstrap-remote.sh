#!/usr/bin/env bash
# Vita Guard — remote Supabase bootstrap (non-interactive where possible)
# Prerequisites:
#   - supabase CLI logged in (supabase login) OR SUPABASE_ACCESS_TOKEN
#   - SUPABASE_DB_PASSWORD (for link) optional if already linked
#   - SUPABASE_SERVICE_ROLE_KEY for seed --apply
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_REF="${SUPABASE_PROJECT_REF:-fxmxhcyfkokagplitdgi}"
URL="${SUPABASE_URL:-https://${PROJECT_REF}.supabase.co}"

cd "$ROOT"

echo "==> Project: $PROJECT_REF"
echo "==> URL: $URL"

if ! command -v supabase >/dev/null 2>&1; then
  echo "error: supabase CLI not found" >&2
  exit 1
fi

if ! supabase projects list >/dev/null 2>&1; then
  echo "error: not logged in. Run: supabase login" >&2
  echo "  or: export SUPABASE_ACCESS_TOKEN=..." >&2
  exit 1
fi

if [[ ! -f "$ROOT/supabase/.temp/project-ref" ]] && [[ ! -f "$ROOT/.supabase/project-ref" ]]; then
  echo "==> Linking project..."
  if [[ -n "${SUPABASE_DB_PASSWORD:-}" ]]; then
    supabase link --project-ref "$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD"
  else
    supabase link --project-ref "$PROJECT_REF"
  fi
else
  echo "==> Already linked (or .temp present)"
fi

echo "==> Pushing migrations..."
supabase db push

echo "==> Deploying Edge Functions..."
for fn in account-delete catalog-sync issues-sync issue-push; do
  echo "    deploy $fn"
  supabase functions deploy "$fn" --project-ref "$PROJECT_REF"
done

if [[ -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ]]; then
  echo "==> Seeding catalog (apply)..."
  export SUPABASE_URL="$URL"
  cd "$ROOT/scripts"
  npm install --silent
  npx tsx seed-catalog.ts --apply
  echo "==> Seed done"
else
  echo "==> Skip seed (set SUPABASE_SERVICE_ROLE_KEY to apply fixtures)"
  echo "    Dry-run: (cd scripts && npx tsx seed-catalog.ts)"
fi

echo ""
echo "Next:"
echo "  1. Copy anon key into apps/mobile/.env"
echo "  2. pnpm --filter mobile start"
echo "  3. Enable Email OTP in Auth settings if needed"
echo "Done."
