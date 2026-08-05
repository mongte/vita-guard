#!/usr/bin/env bash
# Concatenate supabase/migrations/*.sql → scripts/out/bootstrap-remote.sql
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/scripts/out/bootstrap-remote.sql"
mkdir -p "$ROOT/scripts/out"

{
  echo "-- Vita Guard remote bootstrap"
  echo "-- Project: fxmxhcyfkokagplitdgi"
  echo "-- Paste into Supabase Dashboard → SQL Editor → Run"
  echo "-- Source: supabase/migrations/ (timestamp order)"
  echo ""
  for f in "$ROOT"/supabase/migrations/*.sql; do
    echo ""
    echo "-- ============================================================"
    echo "-- FILE: $(basename "$f")"
    echo "-- ============================================================"
    echo ""
    cat "$f"
    echo ""
  done
} > "$OUT"

echo "Wrote $OUT ($(wc -c < "$OUT") bytes)"
