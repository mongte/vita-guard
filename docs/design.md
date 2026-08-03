# Vita Guard — 영양제 인텔리전스 앱 (Technical Design)

| Field | Value |
|-------|-------|
| **Title** | Vita Guard Technical Design |
| **Author** | design-doc-writer |
| **Date** | 2026-08-03 |
| **Status** | Draft rev.3 — approved for implementation (deferred kickoff); OQ1/OQ3 resolved |
| **Repo** | `/Users/mongte/github/vita-guard` (greenfield, empty) |
| **Market** | Korea-first consumer (건강정보 + 습관 가드, **not** medical device / prescription) |
| **Client** | React Native (Expo SDK **53**, managed + EAS dev builds) |
| **Backend** | Supabase (Postgres, Auth, RLS, Storage, Edge Functions, pg_cron) |

---

## Overview

Vita Guard is a Korea-first consumer app that helps people manage dietary supplements (**건강기능식품**) safely and consistently. It has two pillars:

1. **My Stack** — identify products (barcode / OCR / search), show structured product truth from a preloaded catalog (dose, claims, timing, intervals, how long the user has been taking them), and support local alarms + check-ins.
2. **Trust Watch** — continuously monitor MFDS-related issues (recalls, sales bans, non-compliance) and push alerts when a product in the user’s stack is affected — only after high-confidence product linking.

The core architectural bet is **DB-first catalog intelligence**: the phone extracts identifiers only; product body and issue state live in Supabase. LLMs assist matching/enrichment for unknown products, never as the primary interpretation path. Schedulers keep catalog and issues fresh. The product is health *information and habit support*, with explicit legal disclaimers — not diagnosis, treatment, or a medical device.

**Catalog access is RPC-only** via **SECURITY DEFINER** functions (`match_products`, `get_product_detail`, `get_my_stack_today`) — not unrestricted PostgREST dumps. Every public table has RLS. Check-in is **one per stack item per local calendar day** (MVP model A). Issue linking and push outbox have a normative state machine with confidence thresholds; Trust UI shows **push-eligible links only**.

This document specifies stack choices, schema (migration-ready SQL), matching pipeline, ingest adapters, client architecture (FSD-lite for RN), security/RLS, observability, rollout milestones M0–M9, and an ordered PR plan an engineer can implement from an empty repo.

---

## Background & Motivation

### Problem

Korean consumers stack many supplements with weak tooling for:

- **Identity** — same product sold under multiple names; labels are hard to search; barcode coverage is incomplete.
- **Habit** — “when did I start?”, “did I take today’s dose?”, local reminders that work offline.
- **Trust** — 식약처 회수·판매중지·부적합 events exist publicly but do not automatically map to “what *I* am taking.”

Existing solutions either focus on pure e-commerce search, generic pill trackers without KR regulatory data, or heavy “AI chat about the bottle photo” that is slow, expensive, and unreliable for structured facts.

### Current state

Greenfield repository. No production code, schema, or infra yet.

### Pain points the design must solve

| Pain | Design response |
|------|-----------------|
| Slow / hallucinated product facts if LLM is primary | DB-first; LLM only for rank assist / pending enrichment |
| Regulatory data changes continuously | `daily_catalog_sync`, `issues_sync` jobs + `ingest_runs` audit |
| Unstable external IDs / API fields | Source **adapters** + internal UUID PKs + `product_source_links` |
| Health-data sensitivity | RLS owner-only for stack/logs; optional photo delete; disclaimers |
| Offline habit UX | Local notifications for alarms; check-in sync when online |
| Bulk scrape / redistribution risk | RPC-only catalog surface; `raw_payload` service-role only; 90-day raw TTL default |
| False-positive Trust push | Link confidence thresholds; name-only links never auto-push |

### Why DB-first

- p95 barcode/exact name target **&lt; 500ms**; fuzzy **&lt; 1.5s** — only possible with indexed Postgres + selective client payload.
- Claims, doses, and issue status must be **attributable to sources** for Trust UI and legal posture.
- LLM cost and latency scale poorly with “every scan interprets the bottle.”

---

## Goals & Non-Goals

### Goals (MVP)

| ID | Goal |
|----|------|
| G1 | Expo RN app with Supabase Auth (email magic link + optional Apple/Google later) |
| G2 | Seeded KR 건강기능식품 catalog with search (exact + FTS + trigram) and product detail cards citing sources |
| G3 | User stack: add product, `started_at`, watch flag, home “Today” view |
| G4 | Local dose alarms + check-in logs synced to `intake_logs` (**daily check-in model A**) |
| G5 | Issues table + scheduled sync + Trust UI on product/stack |
| G6 | Watch + remote push when **high-confidence** issue matches stack items with `watch_enabled` |
| G7 | **Barcode scan path** into matching pipeline (OCR optional stretch in same or later PR) |
| G8 | Unmatched products → `pending_products` queue with user-confirm UX |
| G9 | Legal disclaimers surface + account/data deletion (personal-info-act posture) |

### Non-Goals (MVP)

| Non-goal | Rationale |
|----------|-----------|
| Medical diagnosis, dosing advice, interaction “safety score” as clinical claim | Regulatory; app is information + habit |
| Full multi-substance interaction graph | High false-positive risk; **no `interaction_rules` table in MVP** |
| Large-scale review crawling / ratings marketplace | Legal/ToS; **no `product_ratings_snapshot` table in MVP** |
| Marketplace / checkout | Out of product scope |
| Multi-country catalog | Korea-first; P3 overseas later |
| Bare React Native unless Expo blocked | Prefer Expo for speed (camera, notifications, OTA) |
| Real-time collaboration / family shared stacks | Post-MVP |
| Per-slot multi-dose check-in completion | Deferred (model B); alarms may still fire multiple times/day |
| On-device full catalog / embeddings offline search | Out of scope; online RPC only |
| Realtime Supabase subscriptions for issues | Poll on open + push; no Realtime dependency MVP |

### Phase 0 gate (blocking for production catalog)

Before trusting production ingest, complete **PR0 / Phase 0 checklist** (exit criteria below). Scaffold, fixtures, and UI may proceed in parallel with mock data.

1. **MFDS / 식품안전나라 API terms** — allowed use, rate limits, attribution, redistributability of product fields.
2. **Field coverage audit** — map source fields → our schema (product name, manufacturer, barcode, daily dose, functional ingredients, claims, report number / 품목제조신고번호, etc.).
3. **Stable external IDs** — which field is durable across refreshes? If none, composite keys + content hashes.
4. **Issue feed shape** — recall / sales stop / non-compliance join keys to products.
5. **Sample real payloads** (redacted) committed under `scripts/fixtures/` for adapter unit tests.
6. **Rate limit & volume estimate** written into `docs/phase0-mfds-audit.md`.

**Exit criteria (Phase 0 done):** field map signed off, at least one adapter path produces ≥100 normalized fixture-equivalent rows, terms summary does not block storing the fields we expose via RPC, join-key strategy for issues chosen.

**Design rule:** all external sources go through **adapters** (`supabase/functions/_shared/adapters/*`) so field renames and ID instability do not rewrite core tables.

---

## Key Decisions

| # | Decision | Choice | Rationale |
|---|----------|--------|-----------|
| KD1 | Client framework | **Expo SDK 53** (managed + EAS dev builds) | Pin major SDK for barcode/notifications APIs. Barcode via **`expo-camera` `CameraView` barcode scanning** (not legacy `expo-barcode-scanner`). Bare only if hard-blocked. |
| KD2 | Navigation / structure | **Expo Router + FSD-lite layers** | File-based routes; layers keep RN growth sane. |
| KD3 | Backend | **Supabase single project** | Auth, Postgres, RLS, Storage, Edge Functions, Vault. |
| KD4 | Catalog intelligence | **DB-first; LLM assist only** | Latency, cost, source attribution. |
| KD5 | Job scheduler | **`pg_cron` + `pg_net` → Edge Functions** + Vault secret | Native pattern; bulk seed via GHA/script (Edge time limits). |
| KD6 | Search | **`pg_trgm` primary + FTS assist on generated `search_tsv`** | Korean morphology weak in stock FTS; use `simple` config deliberately (not `ko` until custom dict). Trgm carries fuzzy quality. |
| KD7 | Matching confirmation | **User confirm required before stack add** | Trust Watch correctness. |
| KD8 | Alarms vs Trust alerts | **Local dose; Expo Push for issues** | Offline dose; server-detected issues. |
| KD9 | Primary keys | **Internal UUID + `product_source_links`** | Survive unstable upstream IDs. |
| KD10 | Catalog size MVP | **Full dump if terms allow; quality flags** | `is_searchable`, `data_completeness`; subset if rate-limited. |
| KD11 | Photos | **Optional Storage; delete-after-match default** | Privacy; on-device scan first. |
| KD12 | Monetization | **Out of MVP** | Schema does not block later Pro. |
| KD13 | Product legal posture | **Health info + habit guard; fixed disclaimers** | Not medical advice / device. |
| KD14 | Language | **Korean UI primary; code English** | `shared/i18n/ko.ts` hard-coded map until second locale. |
| KD15 | Monorepo tooling | **pnpm workspaces** (no Turborepo day-1) | Simple: `apps/mobile`, `supabase/`, `scripts/`, optional `packages/shared-types`. |
| KD16 | Server state / cache | **TanStack Query v5** | Match results, stack, today; offline mutation queue for check-ins. |
| KD17 | Validation | **zod at API boundaries from PR1** | Parse RPC/REST responses and Edge JSON; `packages/shared-types` when second consumer appears. |
| KD18 | Testing | **Adapter unit tests + SQL RLS tests in CI from PR2**; Maestro later | pgTAP or `supabase test` SQL files; no Detox required MVP. |
| KD19 | LLM provider (match-assist) | **Optional; default off (`ff_llm_match_assist=false`)**; if on, OpenAI-compatible API via Vault (provider swappable) | Do not block barcode/search path. |
| KD20 | Catalog exposure | **RPC-only for clients** — mandatory SECURITY DEFINER RPCs: `match_products`, `get_product_detail`, **`get_my_stack_today`**; no direct table SELECT grants for anon/authenticated on catalog tables | Mitigates bulk scrape; stack/Home hydrate via `get_my_stack_today` (never embed `products` via PostgREST). |
| KD21 | Check-in model | **Model A: one check-in per stack item per local day** | Multi `schedule_times` still fire local alarms; UI is daily taken/not. Model B (per-slot) post-MVP. |
| KD22 | Raw payload retention | **90 days default** then null/archive via scheduled cleanup | Audit window without infinite redistribution risk. |
| KD23 | Issue auto-push threshold | **Only `exact_report_no` (0.95+) or `exact_barcode` (0.99+)**; name_brand/llm never auto-push | False-positive legal risk. |

---

## Proposed Design

### High-level architecture

```mermaid
flowchart TB
  subgraph Client["Expo RN App SDK 53"]
    UI[Screens / FSD layers]
    LocalNotif[expo-notifications local]
    Camera[CameraView barcode / OCR]
    SBClient[Supabase JS + TanStack Query]
  end

  subgraph Supabase["Supabase Project"]
    Auth[GoTrue Auth]
    PG[(Postgres + RLS on ALL public tables)]
    Storage[Storage: match-photos]
    EF[Edge Functions + secret verify]
    Cron[pg_cron + pg_net]
    Vault[Vault secrets]
  end

  subgraph External["External"]
    MFDS[식품안전나라 / 식약처 APIs]
    ExpoPush[Expo Push API]
    LLM[LLM optional]
  end

  UI --> SBClient
  Camera --> UI
  SBClient --> Auth
  SBClient -->|RPC only for catalog| PG
  SBClient --> Storage
  SBClient --> EF
  LocalNotif --> UI

  Cron -->|Bearer secret + apikey| EF
  EF --> PG
  EF --> MFDS
  EF --> ExpoPush
  EF --> LLM
  EF --> Vault
```

### Monorepo / repo layout (greenfield)

```text
vita-guard/
  apps/
    mobile/                 # Expo RN SDK 53
      app/                  # Expo Router (thin)
      src/
        pages/
        widgets/
        features/
        entities/
        shared/
          api/
          i18n/ko.ts
          lib/
          ui/
          config/
  packages/
    shared-types/           # zod schemas when needed by scripts + mobile
  supabase/
    config.toml
    migrations/
    tests/                  # RLS SQL tests
    seed/
    functions/
      _shared/
        adapters/
        auth.ts             # verifyCronSecret / requireUser
        barcodes.ts
      catalog-sync/
      issues-sync/
      match-assist/
      issue-push/
      account-delete/
      enrichment-pass/      # optional / post-MVP calendar
      raw-payload-cleanup/
  scripts/
    seed-catalog.ts
    perf-match-baseline.ts
    phase0-field-audit.ts
    fixtures/               # redacted real + synthetic
  docs/
    phase0-mfds-audit.md
    perf-baseline.md
    legal/
  .github/workflows/ci.yml
  pnpm-workspace.yaml
  package.json
  README.md
```

### Client architecture (FSD-lite)

| Layer | Responsibility | Examples |
|-------|----------------|----------|
| `app/` (Expo Router) | route files only | `app/(tabs)/index.tsx`, deep link routes |
| `pages/` | screen composition | `pages/home`, `pages/product-detail` |
| `widgets/` | multi-feature UI blocks | `widgets/today-stack`, `widgets/trust-banner` |
| `features/` | user interactions | `search-product`, `check-in`, `scan-barcode`, `watch-toggle` |
| `entities/` | domain + mappers + zod | `product`, `stack-item`, `issue` |
| `shared/` | supabase, query client, ui, i18n, config | `shared/api/supabase.ts` |

Import rule: only downward (pages → widgets → features → entities → shared).

**Deep links (app scheme `vitaguard`):**

| Path | Screen |
|------|--------|
| `vitaguard://products/:productId` | Product detail |
| `vitaguard://products/:productId/issues/:issueId` | Product detail scrolled to Trust / issue sheet |
| `vitaguard://stack` | Stack tab |
| `vitaguard://pending/:pendingId` | Pending status (auth) |

Register in `app.json` → `expo.scheme: "vitaguard"` and Expo Router linking config. Push `data` payload: `{ "url": "vitaguard://products/.../issues/..." }`.

### Pillar A — My Stack (flow)

```mermaid
sequenceDiagram
  actor U as User
  participant App as Expo App
  participant SB as Supabase
  participant DB as Postgres

  U->>App: Search / barcode / OCR
  App->>SB: RPC match_products
  SB->>DB: barcode → exact name → FTS/trgm/OCR tokens
  DB-->>App: candidates + scores + match_method
  opt Low confidence spread
    App->>SB: match-assist Edge (LLM rank, flag off by default)
    SB-->>App: re-ranked candidates
  end
  U->>App: Confirm product
  App->>SB: insert user_stack_items
  App->>App: schedule local notifications (all schedule_times)
  U->>App: Check-in today (once per item per local day)
  App->>SB: upsert-like intake_logs (client_id + daily uniqueness)
```

### Pillar B — Trust Watch (flow)

```mermaid
sequenceDiagram
  participant Cron as pg_cron
  participant Sync as issues-sync
  participant DB as Postgres
  participant Push as issue-push
  participant Expo as Expo Push API
  participant App as User device

  Cron->>Sync: HTTP + cron secret
  Sync->>Sync: adapter fetch issues
  Sync->>DB: upsert issues
  Sync->>DB: link products (ordered methods + confidence)
  Sync->>DB: enqueue issue_notifications (strict filters)
  Sync->>DB: ingest_runs
  Cron->>Push: every 15m or after sync
  Push->>DB: claim pending outbox rows
  Push->>Expo: batches ≤100
  Expo->>App: remote notification + deep link
  Note over Push,DB: suppress on resolved / watch off / low confidence
```

### Matching pipeline (authoritative)

Order is fixed; **user confirm is mandatory** before `user_stack_items` insert.

```text
1. barcode exact on normalize_barcode(input)
2. exact name on name_normalized = lower(trim(query_text))
3. fuzzy: pg_trgm similarity + FTS on search_tsv (blend)
4. if ocr_tokens present: token overlap / word_similarity boost (same fuzzy path)
5. optional LLM re-rank if top1 - top2 < ε and ff_llm_match_assist
6. user confirms one candidate OR "not listed"
7. if not listed → pending_products (+ optional photo)
```

**Performance targets**

| Path | p95 |
|------|-----|
| Exact barcode or exact name hit | &lt; 500ms |
| Fuzzy search / OCR top-k | &lt; 1.5s |
| End-to-end “normal path feel” | &lt; 1–2s (excl. user think; LLM may exceed) |

**Performance measurement plan (M2 gate)**

1. Seed **N ≥ 10_000** synthetic/fixture products (`scripts/seed-catalog.ts --perf`).
2. Run `scripts/perf-match-baseline.ts`: 50 sequential `match_products` calls per path (barcode, exact name, fuzzy, ocr_tokens) against staging; record p50/p95.
3. Capture `EXPLAIN (ANALYZE, BUFFERS)` for each path once; assert index usage on `products_barcode_uidx`, `products_name_normalized_idx`, `products_search_tsv_idx`, trgm indexes.
4. Write results to `docs/perf-baseline.md`. **M2 does not close** without p95 meeting targets on staging or documented waiver with root cause.

**Indexes (minimum)**

- Unique partial `products(barcode)` where not null
- Btree `products(name_normalized)`
- GIN `products(search_tsv)` — **same expression as query**
- GIN trgm on `name`, `brand_name`
- `products(report_no)` where not null
- `product_ingredients(product_id)`, `issues(status, published_at)`
- `product_issue_links(issue_id)`, `product_issue_links(product_id)`
- `user_stack_items(user_id)` where active; unique `(user_id, product_id)` where active
- `user_stack_items(product_id)` where `is_active and watch_enabled` (Trust enqueue)
- `intake_logs(stack_item_id, taken_on)`; partial unique `(user_id, client_id) where client_id is not null`
- Unique daily check-in: partial unique `(stack_item_id, taken_on) where status = 'taken'`
- `issue_notifications(status) where status = 'pending'`

### Ingest architecture

```mermaid
flowchart LR
  subgraph Sources
    S1[P0 Catalog MFDS]
    S2[P0 Issues MFDS]
    S3[P1 Barcode map]
    S4[P1 Ingredient standards]
  end

  subgraph Adapters
    A1[CatalogAdapter]
    A2[IssuesAdapter]
    A3[BarcodeAdapter]
  end

  subgraph Core
    N[Normalize + barcode + hash]
    M[Merge policy]
    U[Upsert products / issues]
    R[ingest_runs]
    L[product_source_links]
  end

  S1 --> A1 --> N --> M --> U --> R
  S2 --> A2 --> N --> U
  S3 --> A3 --> N --> M
  U --> L
```

**Adapter interface**

```ts
// supabase/functions/_shared/adapters/types.ts
export type SourceSystem = 'mfds_catalog' | 'mfds_issues' | 'barcode_map' | 'manual';

export interface RawRecord {
  source: SourceSystem;
  sourceRecordId: string;
  payload: Record<string, unknown>;
  fetchedAt: string;
}

export interface NormalizedProduct {
  externalKey: string;
  name: string;
  brandName?: string;
  manufacturerName?: string;
  barcode?: string;          // already normalize_barcode()
  reportNo?: string;
  dailyDoseText?: string;
  howToTakeText?: string;
  raw: Record<string, unknown>;
  contentHash: string;
}

export interface CatalogAdapter {
  source: SourceSystem;
  fetchPage(cursor: string | null): Promise<{ records: RawRecord[]; nextCursor: string | null }>;
  normalize(raw: RawRecord): NormalizedProduct | null;
}
```

**Barcode normalize (shared SQL + TS)**

```sql
create or replace function public.normalize_barcode(input text)
returns text
language sql
immutable
as $$
  select nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '');
$$;
```

Adapters and RPC both call this; **write path** stores only normalized barcodes.

#### Product merge policy (normative)

When ingesting a normalized product:

1. **Lookup existing product** in order:
   1. `product_source_links (source_system, external_key)` → existing `product_id`
   2. else `report_no` exact match (if non-null)
   3. else `barcode` exact match (if non-null)
   4. else **create** new `products` row
2. **Always** upsert `product_source_links` for this source (attach, do not orphan).
3. **Field update rules** when `content_hash` changes:
   - Overwrite ingest-owned fields: `name`, `brand_name`, `manufacturer_name`, `barcode`, `report_no`, dose/how-to texts, `last_synced_at`, `data_completeness`.
   - **Never delete** a product that has `user_stack_items` (`ON DELETE RESTRICT` on stack FK). Soft-deactivate (`is_active = false`) only if source says discontinued **and** policy allows.
   - **Manual curation (post-MVP):** `products.locked_fields text[]` — if set, skip those columns on sync. MVP: no locked fields; ops fixes via service role.
4. **Collision:** two sources map different external keys to same barcode → single product, two source links. Conflicting names: prefer source priority `mfds_catalog > barcode_map > manual`; log conflict in `ingest_runs.stats.conflicts`.
5. Fixtures: Phase 0 requires redacted real payloads in `scripts/fixtures/` for merge unit tests (barcode collide, report_no attach, new create).

**Raw payload:** stored on `product_source_links.raw_payload` and `issues.raw_payload`; **not exposed** via client RPCs; cleaned after **90 days** by `raw-payload-cleanup` job (`raw_payload = null`, keep keys/hashes).

### Issue linking & notification state machine (normative)

#### Link order (per new/updated issue)

For each issue, attempt product links in order; stop adding lower-confidence methods once a high-confidence link exists for a product (multiple products may still link if issue lists many SKUs).

| Step | `link_method` | Confidence | Auto-link to `product_issue_links`? | Eligible for **push**? |
|------|---------------|------------|--------------------------------------|-------------------------|
| 1 | `exact_report_no` | 0.95 | Yes if report_no match | **Yes** if ≥ 0.95 |
| 2 | `exact_barcode` | 0.99 | Yes if barcode in issue payload maps | **Yes** if ≥ 0.99 |
| 3 | `name_brand` | 0.50–0.85 (similarity) | Yes only if similarity ≥ 0.80 **and** manufacturer match; else queue `link_review` | **No** (never auto-push) |
| 4 | `llm` | model score | Only if `ff_llm_issue_link`; store as needs_review | **No** |
| 5 | `manual` | 1.0 | Ops only | **Yes** |

Constants (config table or function defaults):

- `auto_link_min_confidence`: method-specific as table above
- `push_min_confidence`: **0.95** and `link_method in ('exact_report_no','exact_barcode','manual')`
- Ambiguous name_brand: write row to `issue_link_candidates` **or** leave unlinked and log — **MVP: do not link name_brand below 0.80; never push**

#### When is an issue “new” for notifications?

Enqueue when **all** hold:

1. `issues.status = 'active'`
2. Link row exists with push-eligible method/confidence
3. Stack item: `is_active` and `watch_enabled` for that `product_id`
4. No existing `issue_notifications` unique `(user_id, issue_id, product_id)` **or** prior row was `suppressed` and issue **re-activated** from `resolved` → `active` (re-open): allow new pending only if `content_hash` changed or status transitioned resolved→active
5. User has ≥1 active `user_devices` token (else still enqueue as `pending` for later device register — or `suppressed` with reason `no_device`; **MVP: enqueue pending**, push job no-ops until token exists, max age 7 days then `suppressed`)

#### Outbox state machine (`issue_notifications.status`)

```text
pending → sent | failed | suppressed
failed → pending (retry, max 5) | suppressed
```

| Event | Transition |
|-------|------------|
| Enqueue | → `pending` |
| Expo ticket ok | → `sent` + `expo_ticket_id`, `sent_at` |
| Expo ticket error DeviceNotRegistered | → `suppressed`, deactivate device |
| Transient error | → `failed`, increment `attempt_count`, retry with backoff |
| `watch_enabled` false | pending rows for that stack product → `suppressed` (`reason=watch_off`) |
| Issue `resolved` | pending → `suppressed` (`reason=issue_resolved`) |
| Account logout / delete | delete or suppress all user outbox + devices |
| Max attempts | → `suppressed` (`reason=max_attempts`) |

**Receipt polling (P1, not MVP-blocking):** optional job to fetch Expo receipts; mark bad tokens inactive.

#### PR8 acceptance fixtures (hard gate before PR9 push)

- Fixture issue with known `report_no` → links correct product; enqueue push for watching user.
- Fixture issue with ambiguous shared name only → **no** push-eligible link.
- User with `watch_enabled=false` → no pending outbox (or suppressed).

### Check-in model A (normative)

**Decision: Model A for MVP.**

- `schedule_times time[]` drives **local notification fire times only** (multiple alarms/day OK).
- `intake_logs`: **at most one `status='taken'` row per `(stack_item_id, taken_on)`** (partial unique index).
- Today UI: **taken / not taken** for the calendar day (not “2 of 3 doses”).
- `skipped` allowed once per day similarly (optional; if both needed, prefer last write wins via client upsert using fixed `client_id = hash(stack_item_id, taken_on, 'taken')` for online path).
- **Timezone:** `profiles.timezone` IANA string, default **`Asia/Seoul`**. Client computes `taken_on` in that zone; server does not convert.

**Model B (post-MVP):** add `dose_index smallint` + unique `(stack_item_id, taken_on, dose_index) where status='taken'`.

### Schedulers

| Job name | Schedule (KST) | Mechanism | Function | Timeout |
|----------|----------------|-----------|----------|---------|
| `daily_catalog_sync` | 03:30 daily | pg_cron → net.http_post | `catalog-sync` | 150_000 ms |
| `issues_sync` | every 6h | pg_cron → Edge | `issues-sync` | 150_000 ms |
| `issue_push_dispatch` | every 15 min | pg_cron → Edge | `issue-push` | 60_000 ms |
| `raw_payload_cleanup` | weekly | pg_cron → Edge | `raw-payload-cleanup` | 60_000 ms |
| `enrichment_pass` | weekly optional | pg_cron → Edge | `enrichment-pass` | 150_000 ms |
| Bulk seed | on-demand | GHA / local | service role | n/a |

**Platform notes:** On hosted Supabase, enable **`pg_cron`** and **`pg_net`** in Dashboard → Database → Extensions (or migrations if permitted). Jobs ship **disabled / commented** until Vault secrets exist.

#### Cron SQL template (copy-paste)

Vault secrets (create before scheduling):

- `project_url` — e.g. `https://xxxx.supabase.co`
- `service_role_key` — **service role JWT** (not publishable)
- `cron_function_secret` — long random shared secret also set as Edge env `CRON_SECRET`

```sql
-- Only after vault secrets exist. Do not enable in CI empty projects.
-- Example: issues-sync every 6 hours
select cron.schedule(
  'issues-sync-every-6h',
  '0 */6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/issues-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_function_secret')
    ),
    body := jsonb_build_object('mode', 'incremental', 'invoked_at', now()),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);

select cron.schedule(
  'issue-push-every-15m',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/issue-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_function_secret')
    ),
    body := jsonb_build_object('invoked_at', now()),
    timeout_milliseconds := 60000
  ) as request_id;
  $$
);
```

**Publishable/anon key alone is insufficient** for sync/push. Edge functions must reject requests missing valid `x-cron-secret` (or non-service JWT for admin paths).

#### Edge secret verification (required)

```ts
// supabase/functions/_shared/auth.ts
export function isCronAuthorized(req: Request): boolean {
  const secret = Deno.env.get('CRON_SECRET');
  const header = req.headers.get('x-cron-secret');
  return Boolean(secret && header === secret);
}

// In each cron handler (catalog-sync, issues-sync, issue-push, raw-payload-cleanup):
export async function handler(req: Request): Promise<Response> {
  if (!isCronAuthorized(req)) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  // ... job body
}
```

Do **not** `throw new Response(...)` — return the 401 from the handler (or throw a small `HttpError` that a shared wrapper maps to 401).

User-facing functions (`match-assist`, `account-delete`) verify **user JWT** via Supabase; they must **not** accept only the anon key for privileged actions.

### Push strategy

| Concern | Approach |
|---------|----------|
| Dose reminders | **Local** `expo-notifications`; reschedule on stack edit |
| Trust Watch | **Remote** Expo Push from `issue-push` |
| Token storage | `user_devices`; refresh token on app foreground / permission grant |
| Multi-device | All active tokens for user receive the same issue notification |
| Batching | ≤100 messages per Expo request; outbox claim in batches |
| Expo Go | Remote push unreliable — **EAS development builds** for PR9+ |
| Channels | Android `trust-alerts` (HIGH); `dose-reminders` (DEFAULT) |
| Deep link | `data.url` = `vitaguard://products/:id/issues/:issueId` |
| Watch off | Suppress pending outbox for that product (see state machine) |
| Logout | Deactivate devices; suppress pending notifications |

### Search ranking v1 + stack hydration (RPC-only catalog)

Clients **do not** `SELECT` from `products` (or other catalog tables) directly. **Canonical client RPCs** (all `SECURITY DEFINER`, `set search_path = public`, never return `raw_payload`):

| RPC | Purpose |
|-----|---------|
| `match_products(...)` | Search / barcode / OCR candidates |
| `get_product_detail(product_id)` | Product card + claims + ingredients + Trust issues |
| **`get_my_stack_today(p_taken_on date default null)`** | **Mandatory** Home/Stack hydration: stack rows + safe product fields + today intake + Trust badges |

**CI assert (PR2):** `authenticated` has no `SELECT` privilege on `public.products`; smoke call to `match_products` / `get_my_stack_today` as authenticated still returns data.

#### Exclusive match control-flow contract

| Input | Behavior |
|-------|----------|
| `query_barcode` non-null | Run **barcode only**; `RETURN` after that branch (0–1 rows). **Do not** fall through to exact/fuzzy even if miss. Client may re-call with name/OCR if needed. |
| barcode null, `query_text` non-null | Run **exact_name**; if `FOUND`, `RETURN` (only `match_method = 'exact_name'`, unique ids). If miss, **fall through** to fuzzy. |
| fuzzy / OCR | Only when no exclusive early exit; may use `query_text` and/or `ocr_tokens`. |

In PL/pgSQL, `RETURN QUERY` does **not** exit the function — always follow exclusive branches with bare `RETURN` when done.

```sql
-- search_tsv is a STORED generated column on products (see migrations); GIN on search_tsv only.
-- ALL catalog RPCs below are SECURITY DEFINER from CREATE time (single source of truth).

create or replace function public.match_products(
  query_text text default null,
  query_barcode text default null,
  ocr_tokens text[] default null,
  match_limit int default 20,
  min_score real default 0.15
)
returns table (
  product_id uuid,
  name text,
  brand_name text,
  barcode text,
  match_method text,
  score real
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q_barcode text := public.normalize_barcode(query_barcode);
  q_norm text := nullif(lower(trim(coalesce(query_text, ''))), '');
  lim int := least(greatest(coalesce(match_limit, 20), 1), 50);
begin
  -- 1) barcode exact — exclusive; no fall-through on miss
  if q_barcode is not null then
    return query
      select p.id, p.name, p.brand_name, p.barcode, 'barcode'::text, 1.0::real
      from public.products p
      where p.barcode = q_barcode
        and p.is_active = true
        and p.is_searchable = true
      limit 1;
    return;
  end if;

  -- 2) exact normalized name — if any hit, exclusive; else fall through to fuzzy
  if q_norm is not null then
    return query
      select p.id, p.name, p.brand_name, p.barcode, 'exact_name'::text, 1.0::real
      from public.products p
      where p.name_normalized = q_norm
        and p.is_active = true
        and p.is_searchable = true
      limit lim;
    if found then
      return;
    end if;
  end if;

  -- 3) fuzzy + optional OCR tokens only
  return query
  with base as (
    select
      p.id,
      p.name,
      p.brand_name,
      p.barcode,
      greatest(
        case when q_norm is not null then similarity(p.name, q_norm) else 0 end,
        case when q_norm is not null then similarity(coalesce(p.brand_name, ''), q_norm) else 0 end,
        case
          when q_norm is not null and p.search_tsv @@ plainto_tsquery('simple', q_norm)
          then 0.35 + ts_rank_cd(p.search_tsv, plainto_tsquery('simple', q_norm))
          else 0
        end,
        case
          when ocr_tokens is not null and cardinality(ocr_tokens) > 0 then (
            select coalesce(max(word_similarity(lower(t), p.name)), 0)
            from unnest(ocr_tokens) as t
            where length(trim(t)) >= 2
          )
          else 0
        end
      )::real as score,
      case
        when ocr_tokens is not null and cardinality(ocr_tokens) > 0 then 'ocr_fuzzy'
        else 'fuzzy'
      end as method
    from public.products p
    where p.is_active = true
      and p.is_searchable = true
      and (
        (q_norm is not null and (
          p.name % q_norm
          or coalesce(p.brand_name, '') % q_norm
          or p.search_tsv @@ plainto_tsquery('simple', q_norm)
        ))
        or (
          ocr_tokens is not null and exists (
            select 1 from unnest(ocr_tokens) t
            where length(trim(t)) >= 2
              and (
                word_similarity(lower(t), p.name) > 0.4
                or p.name_normalized like '%' || lower(trim(t)) || '%'
              )
          )
        )
      )
  )
  select b.id, b.name, b.brand_name, b.barcode, b.method, b.score
  from base b
  where b.score >= min_score
  order by b.score desc
  limit lim;
end;
$$;

revoke all on function public.match_products(text, text, text[], int, real) from public;
grant execute on function public.match_products(text, text, text[], int, real) to authenticated;
-- anon: only if product later enables limited demo search (default OFF)

-- Trust issues in detail/stack: MVP surfaces push-eligible methods only (align with KD23).
-- name_brand / llm links are stored for ops but not shown as user Trust badges.

create or replace function public.get_product_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  select jsonb_build_object(
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'brand_name', p.brand_name,
      'manufacturer_name', p.manufacturer_name,
      'barcode', p.barcode,
      'report_no', p.report_no,
      'daily_dose_text', p.daily_dose_text,
      'how_to_take_text', p.how_to_take_text,
      'timing_text', p.timing_text,
      'form', p.form,
      'image_url', p.image_url,
      'data_completeness', p.data_completeness
      -- raw_payload intentionally omitted
    ),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'claim_text', c.claim_text,
        'claim_code', c.claim_code,
        'source_system', c.source_system
      ))
      from public.product_claims c where c.product_id = p.id
    ), '[]'::jsonb),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.name,
        'amount_text', pi.amount_text,
        'amount_value', pi.amount_value,
        'amount_unit', pi.amount_unit
      ))
      from public.product_ingredients pi
      join public.ingredients i on i.id = pi.ingredient_id
      where pi.product_id = p.id
    ), '[]'::jsonb),
    'active_issues', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'trust_tier', 'confirmed'  -- push-eligible only in this array
      ))
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and pil.link_method in ('exact_report_no', 'exact_barcode', 'manual')
        and (
          (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
          or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
          or (pil.link_method = 'manual' and pil.confidence >= 0.95)
        )
    ), '[]'::jsonb)
  )
  into result
  from public.products p
  where p.id = p_id and p.is_active = true;

  return result;
end;
$$;

revoke all on function public.get_product_detail(uuid) from public;
grant execute on function public.get_product_detail(uuid) to authenticated;

-- Mandatory stack/Home hydration under RPC-only catalog (no PostgREST embed of products)
create or replace function public.get_my_stack_today(p_taken_on date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  tz text;
  day date;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  select coalesce(pr.timezone, 'Asia/Seoul') into tz
  from public.profiles pr where pr.user_id = uid;
  tz := coalesce(tz, 'Asia/Seoul');
  day := coalesce(p_taken_on, (timezone(tz, now()))::date);

  return coalesce((
    select jsonb_agg(row_json order by (row_json->>'created_at') desc)
    from (
      select jsonb_build_object(
        'stack_item_id', s.id,
        'product_id', s.product_id,
        'started_at', s.started_at,
        'schedule_times', s.schedule_times,
        'schedule_days', s.schedule_days,
        'dose_label', s.dose_label,
        'watch_enabled', s.watch_enabled,
        'notes', s.notes,
        'created_at', s.created_at,
        'product', jsonb_build_object(
          'name', p.name,
          'brand_name', p.brand_name,
          'barcode', p.barcode,
          'report_no', p.report_no,
          'image_url', p.image_url,
          'daily_dose_text', p.daily_dose_text,
          'how_to_take_text', p.how_to_take_text
        ),
        'intake_today', (
          select jsonb_build_object(
            'status', il.status,
            'taken_at', il.taken_at,
            'source', il.source
          )
          from public.intake_logs il
          where il.stack_item_id = s.id
            and il.user_id = uid
            and il.taken_on = day
          order by il.taken_at desc
          limit 1
        ),
        'trust_issues', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', iss.id,
            'issue_type', iss.issue_type,
            'title', iss.title,
            'source_url', iss.source_url,
            'link_method', pil.link_method,
            'confidence', pil.confidence,
            'trust_tier', 'confirmed'
          ))
          from public.product_issue_links pil
          join public.issues iss on iss.id = pil.issue_id
          where pil.product_id = s.product_id
            and iss.status = 'active'
            and pil.link_method in ('exact_report_no', 'exact_barcode', 'manual')
            and (
              (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
              or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
              or (pil.link_method = 'manual' and pil.confidence >= 0.95)
            )
        ), '[]'::jsonb)
      ) as row_json
      from public.user_stack_items s
      join public.products p on p.id = s.product_id
      where s.user_id = uid
        and s.is_active = true
        and p.is_active = true
    ) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_my_stack_today(date) from public;
grant execute on function public.get_my_stack_today(date) to authenticated;
```

**SQL unit tests (PR2):**

- Exact name path: only `match_method = 'exact_name'`, unique `product_id`s (no fuzzy duplicates).
- Barcode path with also-populated `query_text`: only `match_method = 'barcode'` (or empty), no fuzzy rows.
- Exact name miss + fuzzy hit: only fuzzy rows after fall-through.
- `authenticated` SELECT on `products` denied; `get_my_stack_today` returns product name for own stack.

Client always shows **candidate list + match_method + score**, never auto-adds.

**Trust UI consistency (KD23):** Product detail and stack badges show **confirmed / push-eligible** links only. Ambiguous `name_brand` / `llm` links stay in DB for ops review but are **not** shown as user-facing Trust alarms in MVP. (If later shown, UI must label “possible match (unconfirmed)” — not default.)

### LLM usage (bounded)

| Use | Trigger | Input | Output | Guardrails |
|-----|---------|-------|--------|------------|
| Rank assist | Top-k score spread &lt; ε and flag on | candidates + OCR text | ordered ids | No dose invention; ranking only |
| Pending enrichment | Service/admin | label text | draft fields on pending | **Service-role only** status→promoted |
| Issue link assist | Flag on | issue text | candidate product ids | Never auto-push |

Store prompts/version in `ingest_runs.meta`.

---

## Data Model Changes

### ER overview (MVP)

```mermaid
erDiagram
  products ||--o{ product_ingredients : has
  ingredients ||--o{ product_ingredients : in
  products ||--o{ product_claims : has
  products ||--o{ product_source_links : sourced
  products ||--o{ product_issue_links : affected
  issues ||--o{ product_issue_links : links
  products ||--o{ user_stack_items : stacked
  users ||--o{ user_stack_items : owns
  user_stack_items ||--o{ intake_logs : logs
  users ||--o{ intake_logs : owns
  users ||--o{ user_devices : devices
  users ||--o{ pending_products : submits
  users ||--o{ profiles : has
  issues ||--o{ issue_notifications : notifies
  ingest_runs ||--o{ products : writes
```

> Future (not MVP migrations): `product_ratings_snapshot`, `interaction_rules`.

> `users` = `auth.users`; `public.profiles` auto-created on signup.

### Migration-ready SQL (MVP core)

```sql
-- supabase/migrations/20260803000000_extensions.sql
create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";
-- Hosted: enable pg_cron, pg_net via Dashboard (or migration if available)

create or replace function public.normalize_barcode(input text)
returns text
language sql
immutable
as $$
  select nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '');
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- supabase/migrations/20260803000001_catalog.sql
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  brand_name text,
  manufacturer_name text,
  barcode text,
  report_no text,
  category text,
  daily_dose_text text,
  how_to_take_text text,
  timing_text text,
  form text,
  image_url text,
  is_active boolean not null default true,
  is_searchable boolean not null default true,
  data_completeness smallint not null default 0 check (data_completeness between 0 and 100),
  content_hash text,
  search_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(brand_name, '') || ' ' ||
      coalesce(manufacturer_name, '')
    )
  ) stored,
  first_seen_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index products_barcode_uidx on public.products (barcode) where barcode is not null;
create index products_name_normalized_idx on public.products (name_normalized);
create index products_name_trgm_idx on public.products using gin (name gin_trgm_ops);
create index products_brand_trgm_idx on public.products using gin (brand_name gin_trgm_ops);
create index products_search_tsv_idx on public.products using gin (search_tsv);
create index products_report_no_idx on public.products (report_no) where report_no is not null;

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  kind text,
  unit_standard text,
  created_at timestamptz not null default now(),
  unique (name_normalized)
);

create table public.product_ingredients (
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  amount_value numeric,
  amount_unit text,
  amount_text text,
  is_primary boolean not null default false,
  primary key (product_id, ingredient_id)
);

create table public.product_claims (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  claim_text text not null,
  claim_code text,
  source_system text,
  created_at timestamptz not null default now()
);
create index product_claims_product_idx on public.product_claims (product_id);

create table public.product_source_links (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  source_system text not null,
  external_key text not null,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  last_seen_at timestamptz not null default now(),
  unique (source_system, external_key)
);
create index product_source_links_product_idx on public.product_source_links (product_id);

-- FUTURE (not MVP): product_ratings_snapshot, interaction_rules
-- See docs / post-MVP migrations when curated data exists.

-- supabase/migrations/20260803000002_issues.sql
create type public.issue_type as enum (
  'recall', 'sales_ban', 'non_compliance', 'other'
);
create type public.issue_status as enum (
  'active', 'resolved', 'unknown'
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  issue_type public.issue_type not null,
  status public.issue_status not null default 'active',
  title text not null,
  summary text,
  body text,
  source_system text not null,
  external_key text not null,
  source_url text,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  resolved_at timestamptz,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  content_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_system, external_key)
);
create index issues_status_published_idx on public.issues (status, published_at desc);
create trigger issues_set_updated_at
  before update on public.issues
  for each row execute function public.set_updated_at();

create table public.product_issue_links (
  product_id uuid not null references public.products(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  link_method text not null check (link_method in (
    'exact_report_no', 'exact_barcode', 'name_brand', 'llm', 'manual'
  )),
  confidence real not null default 1.0 check (confidence >= 0 and confidence <= 1),
  created_at timestamptz not null default now(),
  primary key (product_id, issue_id)
);
create index product_issue_links_issue_idx on public.product_issue_links (issue_id);
create index product_issue_links_product_idx on public.product_issue_links (product_id);

-- supabase/migrations/20260803000003_user_domain.sql
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'ko-KR',
  timezone text not null default 'Asia/Seoul',
  disclaimer_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.user_stack_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  started_at date,
  schedule_times time[] not null default '{}',
  schedule_days int[] not null default '{0,1,2,3,4,5,6}',
  dose_label text,
  watch_enabled boolean not null default true,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index user_stack_active_product_uidx
  on public.user_stack_items (user_id, product_id) where is_active = true;
create index user_stack_user_idx on public.user_stack_items (user_id) where is_active = true;
create index user_stack_watch_product_idx
  on public.user_stack_items (product_id)
  where is_active = true and watch_enabled = true;
create trigger user_stack_items_set_updated_at
  before update on public.user_stack_items
  for each row execute function public.set_updated_at();

create table public.intake_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stack_item_id uuid not null references public.user_stack_items(id) on delete cascade,
  taken_on date not null,
  taken_at timestamptz not null default now(),
  status text not null default 'taken' check (status in ('taken', 'skipped')),
  source text not null default 'manual' check (source in ('manual', 'alarm', 'widget')),
  client_id uuid,
  created_at timestamptz not null default now()
);
create index intake_logs_stack_day_idx on public.intake_logs (stack_item_id, taken_on);
create unique index intake_logs_client_id_uidx
  on public.intake_logs (user_id, client_id) where client_id is not null;
-- Model A: one taken per stack item per local day
create unique index intake_logs_taken_day_uidx
  on public.intake_logs (stack_item_id, taken_on) where status = 'taken';

create table public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);

create table public.pending_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  query_text text,
  barcode text,
  ocr_text text,
  photo_path text,
  status text not null default 'open'
    check (status in ('open', 'cancelled', 'enriching', 'needs_review', 'promoted', 'rejected', 'duplicate')),
  matched_product_id uuid references public.products(id),
  enrichment jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pending_products_status_idx on public.pending_products (status, created_at);
create trigger pending_products_set_updated_at
  before update on public.pending_products
  for each row execute function public.set_updated_at();

-- Users may only soft-cancel; promotion is service-role only (enforced by RLS + trigger)
create or replace function public.pending_products_user_update_guard()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;
  -- authenticated users: only open → cancelled, and cannot set matched/enrichment/promoted paths
  if old.status = 'open' and new.status = 'cancelled'
     and new.matched_product_id is not distinct from old.matched_product_id
     and new.enrichment is not distinct from old.enrichment
     and new.user_id = old.user_id then
    return new;
  end if;
  raise exception 'pending_products: client may only cancel open rows';
end;
$$;

create trigger pending_products_user_update_guard
  before update on public.pending_products
  for each row execute function public.pending_products_user_update_guard();

create table public.ingest_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  source_system text,
  status text not null check (status in ('running', 'succeeded', 'failed', 'partial')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb not null default '{}'::jsonb,
  error_message text,
  meta jsonb not null default '{}'::jsonb
);

create table public.issue_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  stack_item_id uuid references public.user_stack_items(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'suppressed')),
  attempt_count int not null default 0,
  suppress_reason text,
  expo_ticket_id text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, issue_id, product_id)
);
create index issue_notifications_pending_idx
  on public.issue_notifications (status, created_at)
  where status = 'pending';
```

### RLS policies (complete coverage)

**Rule:** every table in `public` has `ENABLE ROW LEVEL SECURITY`. Tables without any policy are **deny-all** for `anon`/`authenticated` (service role bypasses RLS).

```sql
-- supabase/migrations/20260803000005_rls.sql

-- Helper: list expected public tables for CI checklist
-- products, ingredients, product_ingredients, product_claims, product_source_links,
-- issues, product_issue_links, profiles, user_stack_items, intake_logs,
-- user_devices, pending_products, ingest_runs, issue_notifications

alter table public.products enable row level security;
alter table public.ingredients enable row level security;
alter table public.product_ingredients enable row level security;
alter table public.product_claims enable row level security;
alter table public.product_source_links enable row level security;
alter table public.issues enable row level security;
alter table public.product_issue_links enable row level security;
alter table public.profiles enable row level security;
alter table public.user_stack_items enable row level security;
alter table public.intake_logs enable row level security;
alter table public.user_devices enable row level security;
alter table public.pending_products enable row level security;
alter table public.ingest_runs enable row level security;
alter table public.issue_notifications enable row level security;

-- Catalog tables: NO select policies for authenticated/anon (deny-all).
-- Client catalog/stack hydration ONLY via SECURITY DEFINER RPCs created with
-- security definer in CREATE FUNCTION (match_products, get_product_detail,
-- get_my_stack_today). Do not create INVOKER stubs first.
-- CI: assert no table SELECT grant on products for authenticated; RPC smoke still works.

-- Optional locked read for debugging (OFF by default — never for production MVP):
-- create policy products_select_auth on public.products for select to authenticated
--   using (is_active = true);

-- User-owned tables
create policy profiles_own on public.profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy stack_own on public.user_stack_items
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy intake_own_select on public.intake_logs
  for select to authenticated
  using (auth.uid() = user_id);

create policy intake_own_insert on public.intake_logs
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.user_stack_items s
      where s.id = stack_item_id and s.user_id = auth.uid()
    )
  );

create policy intake_own_update on public.intake_logs
  for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.user_stack_items s
      where s.id = stack_item_id and s.user_id = auth.uid()
    )
  );

create policy intake_own_delete on public.intake_logs
  for delete to authenticated
  using (auth.uid() = user_id);

create policy devices_own on public.user_devices
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy pending_select_own on public.pending_products
  for select to authenticated
  using (auth.uid() = user_id);

create policy pending_insert_own on public.pending_products
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'open'
    and matched_product_id is null
    and enrichment is null
  );

create policy pending_update_own on public.pending_products
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
-- column/status transitions enforced by pending_products_user_update_guard trigger

create policy issue_notif_select_own on public.issue_notifications
  for select to authenticated
  using (auth.uid() = user_id);
-- no client insert/update/delete on issue_notifications

-- product_source_links, ingest_runs, issues raw tables: no policies → deny client access
-- RPCs expose only safe issue fields via get_product_detail / get_my_stack_today
```

**RPC security model (normative — single source of truth):** `match_products`, `get_product_detail`, and **`get_my_stack_today`** are created as **`SECURITY DEFINER`** (not invoker) with `set search_path = public`, owned by a privileged role, and only `GRANT EXECUTE` to `authenticated`. They never return `raw_payload`. Trust issue arrays use **push-eligible** link methods only (KD23). Catalog table SELECT stays closed; stack product fields come only from `get_my_stack_today` / `get_product_detail`.

### Grants / privileges hygiene

```sql
-- supabase/migrations/20260803000007_triggers_grants.sql
-- Revoke overly broad defaults if present; pair with RLS.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;

-- User tables: grant DML only where RLS applies
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.user_stack_items to authenticated;
grant select, insert, update, delete on public.intake_logs to authenticated;
grant select, insert, update, delete on public.user_devices to authenticated;
grant select, insert, update on public.pending_products to authenticated;
grant select on public.issue_notifications to authenticated;

-- Catalog/base tables: no direct grants to authenticated/anon (RPC only)
-- service_role bypasses for ingest
```

### Storage

- Bucket `match-photos`: private; path `{user_id}/{pending_id}.jpg`
- Policies: user upload/read/delete own prefix only
- Default: **delete object after successful match** or after 7 days if still open
- Storage policies land with pending feature (PR for barcode can omit photos; PR pending includes policies)

### Migration strategy

1. Extensions + helpers (`normalize_barcode`, `set_updated_at`)
2. Catalog tables + generated `search_tsv` + indexes
3. Issues + links
4. User domain + profile trigger + intake uniques (model A)
5. RLS enable-all + user policies + deny-by-default catalog
6. RPCs as SECURITY DEFINER at CREATE time (`match_products`, `get_product_detail`, `get_my_stack_today`) + EXECUTE grants + exclusive-branch SQL tests
7. Triggers/grants hygiene
8. Cron SQL **commented** until secrets

### Storage / load estimates

| Entity | MVP estimate | Notes |
|--------|--------------|-------|
| products | 10k–50k+ | Phase 0 dependent |
| issues | hundreds–thousands | |
| stack / user | 5–30 | |
| intake_logs | ~1 row/product/day | model A |
| DAU | &lt; 1k | |

---

## API / Interface Changes

Greenfield — all new.

| Operation | Mechanism |
|-----------|-----------|
| Auth | Supabase Auth magic link / OTP |
| Search / match | RPC `match_products` only (SECURITY DEFINER) |
| Product detail | RPC `get_product_detail` only (SECURITY DEFINER) |
| **Home Today / Stack list hydrate** | **RPC `get_my_stack_today` only** (SECURITY DEFINER) — not PostgREST embed |
| Stack CRUD (add/edit/remove) | REST `user_stack_items` (RLS); after write, invalidate and re-call `get_my_stack_today` |
| Check-in | REST `intake_logs` + stack ownership check + daily unique; refresh via `get_my_stack_today` |
| Pending submit | REST insert status=`open`; cancel update only |
| Pending promote | Service role / Edge admin only |
| Device register | REST upsert `user_devices`; refresh on foreground |
| Account delete | Edge `account-delete` (JWT) |
| Match assist | Edge `match-assist` (JWT + flag) |
| Cron jobs | Edge + `x-cron-secret` + service Authorization |

### Edge Function contracts

**`POST /functions/v1/issues-sync`** — cron only

```json
// request headers: Authorization Bearer <service>, x-cron-secret: <CRON_SECRET>
{ "mode": "incremental" }
// response
{ "run_id": "uuid", "upserted_issues": 12, "linked_products": 5, "enqueued_notifications": 3, "status": "succeeded" }
```

**`POST /functions/v1/issue-push`** — cron only

```json
{ "sent": 40, "failed": 1, "suppressed": 3 }
```

**`POST /functions/v1/match-assist`** — user JWT

```json
// request
{ "ocr_text": "...", "candidate_ids": ["uuid"] }
// response
{ "ranked_ids": ["uuid"], "provider": "...", "model": "...", "latency_ms": 820 }
```

**`POST /functions/v1/account-delete`** — user JWT: purge profile, stack, logs, devices, pending, storage, suppress outbox, delete auth user via Admin API.

### Home “Today” / Stack list query shape (normative)

**Single call (preferred):**

```ts
const { data } = await supabase.rpc('get_my_stack_today', {
  p_taken_on: localTodayInProfileTz, // optional; server defaults Asia/Seoul calendar date
});
// data: array of { stack_item_id, product: { name, brand_name, image_url, ... },
//                  intake_today, trust_issues[], watch_enabled, ... }
```

Do **not** load stack via `user_stack_items.select('*, products(*)')` — PostgREST embed requires `SELECT` on `products`, which KD20 forbids.

Optional separate REST only for mutations:

- INSERT/UPDATE/DELETE `user_stack_items` (RLS)
- INSERT `intake_logs` (ownership check)
- Then **invalidate** TanStack Query key `['stack-today']` and re-fetch `get_my_stack_today`

UI: taken / not taken (model A); trust badge if `trust_issues.length > 0` (confirmed / push-eligible only).

---

## Alternatives Considered

### 1) LLM-primary interpretation every scan

| Pros | Cons |
|------|------|
| Fast prototype | Hallucinations, cost, no attribution |

**Rejected** as primary path.

### 2) Separate search engine (OpenSearch / Typesense)

**Defer** until FTS/trgm miss p95 or quality fails.

### 3) External worker instead of Edge + pg_cron

**MVP:** Edge + cron; bulk seed scripts/GHA. Revisit on timeouts.

### 4) Bare React Native vs Expo

**Choose Expo SDK 53** + EAS.

### 5) Server-scheduled dose push

**Rejected** — local alarms for dose.

### 6) Auto-add best match without confirm

**Rejected**.

### 7) PostgREST table read on `products` vs RPC-only

| Pros table read | Cons |
|-----------------|------|
| Less SQL surface | Full-catalog scrape, harder to strip fields, raw leak risk |

**Choose RPC-only (KD20)** for clients. Service role for ingest.

### 8) Supabase Realtime for new issues

| Pros | Cons |
|------|------|
| Instant in-app badge | Extra complexity; push already covers critical path |

**Defer** — open-app refetch + push.

### 9) On-device embeddings / local catalog subset

**Out of scope MVP** — storage and sync cost; online RPC only.

---

## Security & Privacy Considerations

### Threat model (MVP)

| Threat | Severity | Mitigation |
|--------|----------|------------|
| IDOR on stack/logs | High | RLS owner + intake stack ownership check |
| Cross-user intake via FK | High | `WITH CHECK` exists stack owned by auth.uid() |
| Pending privilege escalation | High | Trigger + insert constraints; promote service-only |
| Public table write without RLS | Critical | RLS on **all** public tables; CI checklist |
| Service role leak in client | Critical | Never embed; CI grep |
| Cron abuse with anon key | High | `x-cron-secret` + service JWT; reject mismatch |
| Bulk catalog scrape / redistribution | High | RPC-only; no raw_payload; 90d raw TTL |
| PII in photos | Medium | Optional upload; delete-after-match; private bucket |
| Prompt injection via OCR | Medium | Rank-only LLM; no auto catalog write |
| False Trust push | High | Push only exact_report_no / exact_barcode / manual |
| Medical-advice liability | High | Disclaimers; factual Trust copy |

### AuthN / AuthZ

- User JWT for mutations and RPC execute.
- **Default: authenticated required** for match/detail RPC (anon grants off). Limited anon demo search is a product flag, not default.
- Ingest / push / cleanup: service role + cron secret.

### Data handling

- Account deletion purges all user rows + storage + auth user.
- Analytics: no OCR full text; no raw source payloads.
- Consent surfaces listed under PR10 legal checklist.

### Regulatory caution (Korea)

- Not a medical device; no treatment claims.
- Claims shown as reported information with source system.
- Trust: factual registration notice + `source_url`; avoid clinical orders.
- Legal review before store submit.

---

## Observability

### Logging

- Edge: structured JSON (`run_id`, job, counts, duration, error)
- `ingest_runs` durable history
- Client: Sentry; no PII

### Metrics

- match RPC latency (client-measured + baseline script)
- Zero-result rate
- Pending open count
- issues_sync success; outbox pending age
- issue-push sent/fail/suppress reasons
- Check-in DAU

### Alerting

- `cron.job_run_details` failures last 24h
- issues_sync stale &gt; 36h
- outbox pending &gt; 1000 or oldest pending &gt; 2h

### Perf gate artifact

`docs/perf-baseline.md` from `scripts/perf-match-baseline.ts` (see Performance measurement plan).

---

## Rollout Plan

### Milestones

| Milestone | Deliverable | Gate |
|-----------|-------------|------|
| **Phase 0 / PR0** | MFDS audit doc + fixtures | Exit criteria in Goals |
| **M0** | Expo + Auth + CI lint/tsc | App boots, login works |
| **M1** | Migrations + RLS CI + seed fixtures | RLS tests pass; N products |
| **M2** | Search RPC + detail + **perf baseline** | p95 targets or waiver |
| **M3** | Stack + started_at + Home Today | Confirm-required add |
| **M4** | Barcode path E2E | Scan → match → confirm |
| **M5** | Local alarms + check-in model A | Offline alarm + sync |
| **M6** | Issues sync + link + Trust UI | Fixture link precision gate |
| **M7** | Watch + remote push | Dev build push on fixture |
| **M8** | OCR stretch and/or pending queue | Unmatched → pending |
| **M9** | Legal, settings, account delete, hardening | Store checklist |

### Feature flags

- `ff_llm_match_assist` (default false)
- `ff_llm_issue_link` (default false)
- `ff_ocr_enabled`
- `ff_push_trust`
- `ff_anon_search` (default false)

### Rollback

- Flags off; cron unschedule; Edge redeploy previous; EAS Update OTA; forward-only migrations.

---

## Open Questions

**Implementation status (2026-08-03):** Design is **approved for implementation** but **kickoff is deferred** by product owner. Store this document only — **do not start coding** until explicitly green-lit. Remaining open OQs (2, 4, 5, 6, 7, 8) stay open until kickoff.

### Resolved (product decisions 2026-08-03)

| # | Question | Decision |
|---|----------|----------|
| **OQ1** | Final brand name? | **Keep Vita Guard.** Bundle id / deep-link scheme stay **`vitaguard`**. |
| **OQ3** | Catalog seed strategy? | Prefer **full dump** when Phase 0 terms allow; **`is_searchable` / `data_completeness` quality flags** control search surface (aligns with **KD10**). If rate limits block, fall back to subset seed without changing architecture. |

### Still open (until kickoff)

| # | Question | Options | Impact |
|---|----------|---------|--------|
| OQ2 | Enable `ff_anon_search` for store listing demo? | on/off | scrape vs funnel |
| OQ4 | OCR engine when enabled | Apple Vision / ML Kit / cloud | privacy/cost |
| OQ5 | Social login timing | MVP / post | Auth UX |
| OQ6 | Pending user-visible status depth | detailed / minimal | support load |
| OQ7 | Monetization later: free watch limit? | | product |
| OQ8 | Expo SDK upgrade cadence past 53 | | maintenance |

*Resolved earlier by design (not product OQs): multi-dose model → **A**; raw retention → **90d**; catalog exposure → **RPC-only**; push confidence thresholds → **KD23**; Korean FTS → **simple + trgm primary**.*

---

## Risks

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| MFDS terms block redistribution | High | Medium | Phase 0; RPC minimal fields; link-out |
| Unstable issue→product joins | High | High | Normative link methods; no name auto-push |
| Wrong product in stack | High | Medium | Confirm UX; show brand/barcode |
| False Trust push | High | Medium | KD23 thresholds; PR8 fixture gate before PR9 |
| Expo push / EAS complexity | Medium | High | Dev builds; separate PR9 |
| Edge timeout full sync | Medium | High | Incremental + external seed |
| Search quality Korean | Medium | Medium | trgm primary; perf script |
| Photo PII | Medium | Low | delete-after-match |

---

## References

- Supabase schedule functions (pg_cron + pg_net + Vault): https://supabase.com/docs/guides/functions/schedule-functions
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Expo Notifications: https://docs.expo.dev/versions/latest/sdk/notifications/
- Expo Camera / barcode (CameraView): https://docs.expo.dev/versions/latest/sdk/camera/
- Expo Push API: `https://exp.host/--/api/v2/push/send`
- Feature-Sliced Design: https://feature-sliced.design/
- 식품안전나라 / 식약처 open data (verify at Phase 0)

---

## PR Plan

Each PR is independently reviewable. **Barcode moves earlier.** **CI from PR1.** **Phase 0 is PR0.** Calendar target **7–9 weeks** store-ready (not 5).

### PR0 — Phase 0 MFDS gate

- **Title:** `docs: Phase 0 MFDS/foodsafetykorea audit and fixtures`
- **Files:** `docs/phase0-mfds-audit.md`, `scripts/fixtures/*` (redacted), checklist in README
- **Dependencies:** none
- **Changes:** Terms summary, field map, stable ID choice, issue join keys, rate limits, sample payloads. **Exit criteria** must pass before production seed (PR3 live adapter). Scaffold PRs may proceed with synthetic fixtures.

### PR1 — RN scaffold + Supabase Auth + CI

- **Title:** `chore: Expo SDK 53 scaffold, Auth, pnpm, CI lint/tsc`
- **Files:** `apps/mobile/**`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, `shared/api/supabase.ts`, auth screens, zod baseline, `shared/i18n/ko.ts`
- **Dependencies:** none
- **Changes:** Expo Router tabs, magic-link login, session restore, TanStack Query provider, scheme `vitaguard`. CI: `pnpm lint`, `tsc --noEmit`.

### PR2 — Migrations + RLS + grants + profile trigger + RPC stubs

- **Title:** `feat(db): core schema, RLS all tables, match RPC, grants`
- **Files:** `supabase/migrations/2026080300000*.sql`, `supabase/tests/rls_*.sql`
- **Dependencies:** none (parallel PR1)
- **Changes:** Full MVP schema **without** ratings/interaction_rules; `search_tsv`; model A intake uniques; RLS on every public table; intake ownership checks; pending guard trigger; `handle_new_user`; **SECURITY DEFINER** `match_products` / `get_product_detail` / **`get_my_stack_today`** (CREATE-time definer, exclusive match branches); grants; **CI fails if any public table lacks RLS**; assert no `SELECT` on `products` for authenticated; match exclusivity + stack hydrate smoke tests. Two-user cross-read **and** cross-write intake tests.

### PR3 — Catalog seed/ingest + adapters + perf harness

- **Title:** `feat(ingest): adapters, seed script, catalog-sync, perf baseline script`
- **Files:** `supabase/functions/_shared/adapters/*`, `catalog-sync`, `scripts/seed-catalog.ts`, `scripts/perf-match-baseline.ts`, cron SQL **commented**
- **Dependencies:** PR2; live MFDS only after PR0 exit
- **Changes:** Merge policy implementation, content hash upsert, fixtures seed ≥10k for perf, `ingest_runs`. CI uses fixtures only.

### PR4 — Product search + detail UI

- **Title:** `feat(mobile): search and product detail via RPC`
- **Files:** `entities/product`, `features/search-product`, pages, widgets, source attribution UI
- **Dependencies:** PR1, PR2, PR3 fixtures
- **Changes:** Search → candidates → detail. M2 perf gate runs here on staging.

### PR5 — Barcode scan path

- **Title:** `feat(scan): CameraView barcode → match_products → confirm sheet`
- **Files:** `features/scan-barcode`, camera permissions, normalize barcode client-side
- **Dependencies:** PR4
- **Changes:** EAS-friendly camera barcode (Expo SDK 53 CameraView). No photo upload required. Satisfies G7 primary path early for dogfood.

### PR6 — Stack + Home Today

- **Title:** `feat(mobile): my stack, started_at, home today via get_my_stack_today`
- **Files:** stack entities/features, confirm add (reuse from scan), today widget, TanStack key `['stack-today']`
- **Dependencies:** PR4 (PR5 optional but recommended first); PR2 for `get_my_stack_today`
- **Changes:** Confirm-required add (REST insert stack); **hydrate list/Today only via `get_my_stack_today`** (not product embed); started_at; product name/image/trust from RPC. Check-in completion wiring completes in PR7.

### PR7 — Local alarms + check-in (model A)

- **Title:** `feat(mobile): local dose notifications and daily check-in`
- **Files:** `features/check-in`, `features/schedule-alarms`, intake entity
- **Dependencies:** PR6
- **Changes:** Multi `schedule_times` alarms; one taken/day; `client_id` idempotency; timezone from profile.

### PR8 — Issues sync + linking + Trust UI (**no push**)

- **Title:** `feat(trust): issues-sync, link state machine, Trust UI`
- **Files:** `issues-sync`, issues adapter, Trust widgets, fixture acceptance tests
- **Dependencies:** PR2, PR3, PR6
- **Changes:** Normative linking; enqueue outbox rows but **do not ship push sender** yet. Hard gate: fixture precision (correct link; ambiguous name no push-eligible link).

### PR9 — Watch + Expo remote push

- **Title:** `feat(push): devices, issue-push outbox, deep links, EAS push`
- **Files:** `issue-push`, `register-push`, `watch-toggle`, `app.json` scheme, Android channels
- **Dependencies:** PR7 (notification permission UX), PR8 gate green
- **Changes:** Token refresh; suppress on watch off; deep links; dev-build QA.

### PR10 — Pending queue, OCR optional, settings, legal, hardening

- **Title:** `feat(hardening): pending, optional OCR, legal checklist, account-delete`
- **Files:** pending features, storage policies, `account-delete`, `docs/legal/*`, enrichment stub optional, Sentry
- **Dependencies:** PR5–PR9
- **Changes:** Unmatched → pending; user cancel only; service promote later; OCR if time (`ff_ocr_enabled`); consent matrix; account deletion; feature flags.

### PR dependency graph

```mermaid
flowchart LR
  PR0[PR0 Phase0 Audit]
  PR1[PR1 Scaffold CI Auth]
  PR2[PR2 Schema RLS]
  PR3[PR3 Ingest Seed]
  PR4[PR4 Search UI]
  PR5[PR5 Barcode]
  PR6[PR6 Stack Home]
  PR7[PR7 Alarms Checkin]
  PR8[PR8 Issues Trust]
  PR9[PR9 Push]
  PR10[PR10 Hardening]

  PR0 -.->|gates live MFDS| PR3
  PR1 --> PR4
  PR2 --> PR3
  PR3 --> PR4
  PR4 --> PR5
  PR4 --> PR6
  PR5 --> PR6
  PR6 --> PR7
  PR6 --> PR8
  PR2 --> PR8
  PR7 --> PR9
  PR8 --> PR9
  PR5 --> PR10
  PR9 --> PR10
  PR7 --> PR10
```

### Suggested calendar (solo / small team)

| Weeks | PRs | Notes |
|-------|-----|-------|
| 1 | PR0 start + PR1 + PR2 | CI + schema first |
| 2–3 | PR0 finish + PR3 + PR4 | Perf baseline |
| 3–4 | PR5 + PR6 | Barcode dogfood |
| 5 | PR7 | Alarms + check-in |
| 6 | PR8 | Issues + Trust; **no push until gate** |
| 7 | PR9 | Push + EAS |
| 8–9 | PR10 + store polish | Cut OCR/enrichment if late |

If schedule slips: cut OCR and enrichment-pass; keep barcode + Trust UI + push.

---

## Implementation checklist (DoD MVP)

- [ ] Expo SDK 53 builds iOS/Android via EAS
- [ ] CI: lint, tsc, RLS tests (every public table has RLS enabled)
- [ ] Auth; two-user tests: no cross-read stack; no cross-write intake via foreign `stack_item_id`
- [ ] Pending: user cannot set `promoted` / `matched_product_id`
- [ ] Seeded catalog; `docs/perf-baseline.md` meets p95 or waiver
- [ ] `match_products` barcode / exact_name / fuzzy / ocr_tokens paths exclusive (SQL tests)
- [ ] Catalog RPCs are SECURITY DEFINER; authenticated has no SELECT on `products`
- [ ] Product detail RPC only (no client `raw_payload`); Trust issues push-eligible only
- [ ] `get_my_stack_today` hydrates Home/Stack (name/image/intake/trust)
- [ ] Stack confirm required; `started_at`
- [ ] Barcode E2E (G7)
- [ ] Model A check-in; local multi-alarms
- [ ] Issues sync; link fixtures pass; Trust UI
- [ ] Push only high-confidence links; deep link opens issue; watch off suppresses
- [ ] Pending + disclaimers + account delete
- [ ] No service role in client bundle (CI grep)
- [ ] Cron functions reject missing `x-cron-secret`
- [ ] Phase 0 exit criteria before production MFDS seed

### Legal / consent surface matrix (PR10 `docs/legal/consent-matrix.md`)

| Consent / disclosure | Screen | When |
|---------------------|--------|------|
| Health info disclaimer (not medical advice) | Onboarding + Settings re-view | Before stack use; store `disclaimer_accepted_at` |
| Optional photo for match/pending | Scan / pending submit | Before camera roll / upload |
| Push notification permission | Settings + first watch enable | System prompt |
| Personal info collection notice (KR) | Sign-up / privacy | Link to privacy policy |
| Account / data deletion | Settings | Edge `account-delete` |
| App Store / Play privacy nutrition labels | Store listing | Map data types: health-related habits, identifiers, diagnostics |
| Source attribution on claims/issues | Product detail / Trust | Always visible when data shown |

---

## Revision history

| Date | Author | Notes |
|------|--------|-------|
| 2026-08-03 | design-doc-writer | Initial Draft from product plan v2 |
| 2026-08-03 | design-doc-writer | rev.2 — address design review (RLS, search, linking, model A, cron, RPC-only, PR reorder, KD15–23) |
| 2026-08-03 | design-doc-writer | rev.3 — DEFINER-only catalog RPCs; exclusive match_products branches; get_my_stack_today; Trust UI=push-eligible; PR# labels; cron auth return |
| 2026-08-03 | design-doc-writer | rev.3 product decisions — OQ1 keep Vita Guard / scheme `vitaguard`; OQ3 full dump + quality flags (KD10); implementation deferred (design store only) |
