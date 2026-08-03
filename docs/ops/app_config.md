# `app_config` seeds & feature flags

Supabase project: **`fxmxhcyfkokagplitdgi`**

Server-side feature flags and tunables live in `public.app_config` (KD28).
Clients read via RPC `get_app_config()` (authenticated only). **No direct table SELECT.**

Mobile cannot apply SQL — operators seed/update flags in the Supabase SQL editor or a migration owned by a later DB PR.

## Schema (normative)

```sql
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;
-- No client policies: deny-by-default. Service role / definer_role only.
-- Clients: grant execute on get_app_config() to authenticated.
```

## MVP seed (run once after table exists)

```sql
insert into public.app_config (key, value) values
  ('ff_llm_match_assist', 'false'::jsonb),
  ('ff_llm_issue_link',   'false'::jsonb),
  ('ff_ocr_enabled',      'false'::jsonb),
  ('ff_push_trust',       'false'::jsonb),  -- flip true only after PR9 push QA
  ('ff_anon_search',      'false'::jsonb),  -- LOCKED OFF (KD29 / OQ2)
  ('match_rerank_epsilon', '0.08'::jsonb),
  -- rate-limit tunables (consumed by assert_rpc_rate_limit / RPC bodies)
  ('rpc_limit_match_products',    '60'::jsonb),
  ('rpc_limit_get_product_detail','120'::jsonb)
on conflict (key) do update
  set value = excluded.value,
      updated_at = now();
```

### Flag policy

| Key | Default | Notes |
|-----|---------|-------|
| `ff_llm_match_assist` | `false` | Optional rank assist only; never block barcode/search |
| `ff_llm_issue_link` | `false` | Issue linking LLM off |
| `ff_ocr_enabled` | `false` | OCR stretch (PR10d) |
| `ff_push_trust` | `false` until PR9 QA | Confirmed-only remote push |
| `ff_anon_search` | **`false` locked** | Search/detail only after login |
| `match_rerank_epsilon` | `0.08` | LLM re-rank threshold |
| `rpc_limit_match_products` | `60` / user / rolling hour | Tune without redeploy |
| `rpc_limit_get_product_detail` | `120` / user / rolling hour | Tune without redeploy |

## Client usage (later)

```ts
// RPC only — never select from app_config
const { data } = await supabase.rpc('get_app_config');
// cache with short TTL (e.g. 5–15 min) via TanStack Query
```

## Rollback

- Flip flags to `false` (or restore previous jsonb) via SQL — no app release required.
- `ff_anon_search` must stay `false` for MVP store posture.

## Related

- Design: Observability · Feature flags · KD28 / KD29
- Rate limits & scrape residual risk: [`rate-limits-and-scrape-monitoring.md`](./rate-limits-and-scrape-monitoring.md)
