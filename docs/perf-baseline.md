# Perf baseline — match RPC (placeholder)

| Field | Value |
|-------|-------|
| **Status** | Placeholder — not yet measured |
| **Date** | 2026-08-03 |
| **Project** | Supabase `fxmxhcyfkokagplitdgi` |
| **Harness** | `scripts/seed-catalog.ts --perf` → `scripts/perf-match-baseline.ts` (PR3 / M2) |
| **Seed** | Fixture seed offline (`scripts/fixtures/`, N=100); expand to N≥10_000 for gate |

> Do not treat empty tables below as a pass. Fill after running the harness against a seeded local or staging DB.

## Design targets (normative)

| Path | p95 target | Notes |
|------|------------|-------|
| Exact barcode or exact name | **&lt; 500ms** | `match_products` exclusive barcode / exact_name branch |
| Fuzzy / OCR top-k | **&lt; 1.5s** | `pg_trgm` + FTS `search_tsv` (`simple`) |
| 정상 경로 체감 (user think time excluded) | **&lt; 1–2s** | Client + RPC |

## Measurement plan

1. Seed catalog: `npx tsx scripts/seed-catalog.ts --apply` (or `--sql-out` + psql) with N≥10_000 rows for M2 gate. Current fixtures: **100** products (Track A).
2. Run `scripts/perf-match-baseline.ts` (to land with harness PR / M2) against:
   - exact barcode hits / misses
   - exact name hits
   - fuzzy Korean name queries
3. Record p50 / p95 / p99 below; attach environment (local Supabase vs cloud region).
4. On miss: waiver + root cause in this file (index, cold start, region, N).

## Results (fill in)

| Scenario | N products | samples | p50 | p95 | p99 | Pass? |
|----------|------------|---------|-----|-----|-----|-------|
| exact barcode hit | — | — | — | — | — | — |
| exact barcode miss | — | — | — | — | — | — |
| exact name hit | — | — | — | — | — | — |
| fuzzy top-k | — | — | — | — | — | — |

### Environment

| Item | Value |
|------|-------|
| Supabase project / local | _TBD_ |
| Region | _TBD_ |
| Seed method | fixtures / synthetic |
| Measured at | _TBD_ |
| Client | service role SQL / RPC as authenticated |

### Waiver

_None yet._

## Related

- wiki [[아키텍처-개요]] · [[설계-대안-OQ]] — Performance targets, M2 perf gate
- `scripts/seed-catalog.ts` — fixture / bulk seed
- Indexes: `products_barcode_uidx`, `products_name_normalized_idx`, trgm GIN, `search_tsv` GIN (PR2a)
