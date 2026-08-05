# Rate limits & scrape monitoring

Supabase project: **`fxmxhcyfkokagplitdgi`**

Catalog is **RPC-only** (KD20): clients never `SELECT` from `products` / issues tables.
RPC-only **does not eliminate** systematic extraction. Residual multi-account scrape risk is **accepted for MVP** — do not market the product as scrape-proof.

## MVP quotas (in-RPC)

| RPC | Quota | Window |
|-----|-------|--------|
| `match_products` | **60** / user | rolling hour |
| `get_product_detail` | **120** / user | rolling hour |
| `get_my_stack_today` | none (MVP) | low cardinality |
| `get_app_config` | none (MVP) | low cardinality |

Mechanism: `public.rpc_rate_buckets` + `assert_rpc_rate_limit(rpc, limit)` at the start of match/detail bodies (see design SQL). On exceed:

```text
raise exception 'rate_limit_exceeded' using errcode = 'P0001'
```

Client maps `P0001` / message containing `rate_limit_exceeded` → toast / 429-style UX.
Analytics: `matchFunnel.searchRateLimited({ rpc })` (no query text).

Quota keys `rpc_limit_match_products` / `rpc_limit_get_product_detail` are **seeded now** in `app_config` (see [`app_config.md`](./app_config.md)). RPC bodies still use fixed 60/120 until a follow-up DB PR reads those keys at runtime.

## Auth gate

- Default: **no anon execute** on catalog RPCs (`ff_anon_search = false`, KD29).
- Fuzzy min length: `char_length(q_norm) >= 2` else empty result set.

## Monitoring checklist (ops)

### Daily / on-call glance

1. **429 / rate_limit_exceeded rate** — sustained ceiling hits per user (spike = bot or UX bug).
2. **Unique users near limit** — `rpc_rate_buckets` where `call_count` ≥ 80% of quota in current window.
3. **Zero-result rate** on `match_products` (client funnel `match_search_zero_results`).
4. **`ingest_runs` / `issues_sync` freshness** — stale > 36h is an alert (design §Alerting).
5. **Outbox age** — pending > 1000 or oldest pending > 2h (push path).

### Example inspection SQL (service role / dashboard)

```sql
-- Top match RPC consumers in the current hour bucket
select user_id, rpc_name, window_start, call_count
from public.rpc_rate_buckets
where window_start = date_trunc('hour', now())
  and rpc_name = 'match_products'
order by call_count desc
limit 50;

-- Users at or over match quota (60)
select user_id, call_count, window_start
from public.rpc_rate_buckets
where rpc_name = 'match_products'
  and window_start >= now() - interval '24 hours'
  and call_count >= 60
order by call_count desc;
```

### Client signals

| Event | Meaning |
|-------|---------|
| `match_search_rate_limited` | User hit RPC ceiling |
| `match_search_zero_results` | Catalog miss / bad query |
| `match_barcode_miss_to_search` | Barcode miss → search conversion |
| `match_confirmed` / `match_rejected` | Confirm-before-add funnel |
| `alarm_defaults_parsed` | Confirm schedule defaults (source + times_count; multi-dose signal) |
| `alarm_schedule_confirmed` | Add/swap schedule saved (`alarms_disabled`, mode) |
| `alarm_interval_clash_ack` | User saved despite KD30 clash |
| `alarm_soft_cap_warning` | Projected weekly slots > 56 (KD-S17; multi-item pressure) |

Edge jobs: structured JSON logs (`run_id`, job, counts, duration, error). Durable history in `ingest_runs`.

## Residual risk (accepted)

| Risk | Mitigation | Residual |
|------|------------|----------|
| Bulk catalog scrape via RPC | Auth + rate limits + audit | Multi-account slow scrape still possible |
| Raw field redistribution | 90-day raw TTL; RPC payload minimization | Legal/terms still required (Phase 0) |
| Anon dump | `ff_anon_search` hard OFF | Must stay off for MVP |

Optional later (not MVP DoD): Cloudflare in front of a custom domain; CAPTCHA on abnormal patterns.

## Alerting hooks (design)

- `cron.job_run_details` failures last 24h
- `issues_sync` stale > 36h
- Outbox pending backlog
- Match RPC 429 rate spike / scrape anomaly (from `rpc_rate_buckets` or client analytics)

## Related

- Design: KD20, rate-limit SQL, Observability funnels
- Flags: [`app_config.md`](./app_config.md)
