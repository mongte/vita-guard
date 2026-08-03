# issues-sync

Trust Watch ingest Edge Function (PR8).

**Hard gate:** enqueues `issue_notifications` for **Confirmed** links only. Does **not** call Expo Push (PR9 `issue-push`).

## Behavior

| Mode | When | Result |
|------|------|--------|
| Phase 0 blocked (default incremental) | `FF_LIVE_MFDS_ISSUES` unset/false, no body.records | `200` + `phase0Blocked: true`; `ingest_runs` succeeded with skip note |
| `fixture` / `dry_run` | body.records present | Normalize → upsert issues (dry_run skips writes) → link → Confirmed enqueue |
| Live incremental | Phase 0 exit + flag | Cursor pages via live adapter |
| Unauthorized | missing/wrong `x-cron-secret` | **401** |

## Auth

```http
POST /functions/v1/issues-sync
x-cron-secret: <CRON_SECRET>
Authorization: Bearer <service_role>
Content-Type: application/json

{ "mode": "incremental" }
```

Fixture example:

```json
{
  "mode": "fixture",
  "records": [
    {
      "source": "mfds_issues",
      "sourceRecordId": "notice:example",
      "fetchedAt": "2026-08-03T00:00:00.000Z",
      "payload": {
        "title": "[회수] 예제",
        "issueType": "recall",
        "status": "active",
        "productReportNo": "20140010001"
      }
    }
  ]
}
```

## Response (shape)

```json
{
  "ok": true,
  "run_id": "uuid",
  "upserted_issues": 12,
  "linked_products": 5,
  "enqueued_notifications": 3,
  "status": "succeeded",
  "push_send": false
}
```

## Env

| Name | Required | Notes |
|------|----------|-------|
| `CRON_SECRET` | yes | compared to `x-cron-secret` |
| `SUPABASE_URL` | yes | auto on hosted |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | auto on hosted |
| `FF_LIVE_MFDS_ISSUES` | no | `true` only after counsel exit |
| `ISSUES_PAGE_SIZE` | no | default 100 |
| `ISSUES_MAX_PAGES` | no | default 20 |

## Link methods (KD23/KD25)

| Method | Tier | Push enqueue |
|--------|------|--------------|
| `exact_report_no` (≥0.95) | confirmed | yes if watch on |
| `exact_barcode` (≥0.99) | confirmed | yes if watch on |
| `name_brand` (≥0.80 + mfr) | possible | **never** |
| `manual` (ops script) | confirmed | yes |
| other name_brand | ops_only | never |

## Cron

See commented SQL: `supabase/migrations/20260803170000_issues_sync_cron_comment.sql`.

## Related (PR9)

Expo send is **`issue-push`** (claim SKIP LOCKED + lease). This function only enqueues.

Offline unit gates: `scripts/test-issue-link.ts`.
Ops manual: `scripts/manual-link-issue.ts`, `docs/ops/manual-issue-link.md`.
EAS push: `docs/ops/eas-push.md`.
