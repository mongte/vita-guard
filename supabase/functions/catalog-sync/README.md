# catalog-sync

Incremental catalog ingest Edge Function (PR3).

## Behavior

| Mode | When | Result |
|------|------|--------|
| Phase 0 blocked (default) | `FF_LIVE_MFDS_CATALOG` unset/false | `200` + `phase0Blocked: true`; records `ingest_runs` succeeded with skip note |
| Live incremental | Phase 0 exit + flag | Cursor pages via adapter; `partial` / `succeeded` / `failed` |
| Unauthorized | missing/wrong `x-cron-secret` | **401** |

Full dump / bulk seed is **`scripts/seed-catalog.ts` only** — never this daily job.

## Auth

```http
POST /functions/v1/catalog-sync
x-cron-secret: <CRON_SECRET>
Authorization: Bearer <service_role>
```

## Env

| Name | Required | Notes |
|------|----------|-------|
| `CRON_SECRET` | yes | compared to `x-cron-secret` |
| `SUPABASE_URL` | yes | auto on hosted |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | auto on hosted |
| `FF_LIVE_MFDS_CATALOG` | no | `true` only after counsel exit |
| `CATALOG_PAGE_SIZE` | no | default 100 |
| `CATALOG_MAX_PAGES` | no | default 20 |

## Cron

See commented SQL: `supabase/migrations/20260803160000_catalog_sync_cron_comment.sql`.
