# issue-push

Trust Watch remote push drain (PR9).

Claims `issue_notifications` with **SKIP LOCKED** sending lease, sends Expo Push for **Confirmed** outbox rows only (enqueue gate in `issues-sync`), applies suppress rules, marks `sent` / `failed`+backoff / `suppressed`.

## Behavior

| Step | Detail |
|------|--------|
| Auth | `x-cron-secret` must match `CRON_SECRET` → **401** otherwise |
| Expire | `created_at` older than 7d still pending/failed/sending → `suppressed` (`expired_7d`) |
| Claim | `claim_issue_notifications(100)` — stale `sending` lease → `failed`, then claim with lease 5m |
| Suppress | issue not active; stack inactive; `watch_enabled=false`; `ff_push_trust=false` |
| Defer | no active `user_devices` → back to `pending` + 30m (until 7d expire) |
| Send | Expo batches ≤100; multi-device all active tokens |
| Outcomes | ticket ok → `sent`; DeviceNotRegistered → `suppressed` + deactivate device; transient → `failed` + backoff; attempt ≥5 → `suppressed` (`max_attempts`) |

**Backoff:** `next_attempt_at = now() + (2m * 2^least(attempt_count, 6))` (cap ~2h).

## Auth

```http
POST /functions/v1/issue-push
x-cron-secret: <CRON_SECRET>
Authorization: Bearer <service_role>
Content-Type: application/json
```

## Response

```json
{
  "ok": true,
  "sent": 40,
  "failed": 1,
  "suppressed": 3,
  "deferred": 2,
  "claimed": 46,
  "expired": 0,
  "ff_push_trust": true
}
```

## Env

| Name | Required | Notes |
|------|----------|-------|
| `CRON_SECRET` | yes | compared to `x-cron-secret` |
| `SUPABASE_URL` | yes | auto on hosted |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | auto on hosted |

## Feature flag

`app_config.ff_push_trust` — when `false`, **claim is skipped** (outbox stays pending). Default seed is `false` until PR9 QA on **EAS builds** (Expo Go remote push is unreliable).

## Expo payload (Trust)

```json
{
  "to": "ExponentPushToken[…]",
  "title": "제품 관련 공표 안내",
  "body": "스택의 {productName}에 확인된 이슈가 있습니다. 공식 안내를 확인하세요.",
  "priority": "high",
  "channelId": "trust-alerts",
  "sound": "default",
  "interruptionLevel": "active",
  "data": { "url": "vitaguard://products/{productId}/issues/{issueId}" }
}
```

- Android channel: `trust-alerts` (HIGH) — client creates on register.
- iOS: high priority / interruption `active`. **No** Critical Alerts MVP.
- Do **not** set silent `_contentAvailable` for Trust MVP.

## Cron

See commented SQL: `supabase/migrations/20260803210000_issue_push_cron_comment.sql` (`*/15 * * * *`, 60s timeout).

## Client

- Register tokens: REST upsert `user_devices` (mobile `features/push-register`).
- Deep link open: `vitaguard://products/:id/issues/:issueId` → `/product/:id?issueId=…` + auth `returnTo`.

Offline unit gates: `scripts/test-issue-push.ts`.
