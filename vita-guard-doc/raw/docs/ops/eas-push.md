# EAS builds + Expo remote push (PR9)

**Remote Trust push is unreliable in Expo Go.** Use EAS development or production builds for PR9 QA.

## Why EAS

| Client | Local dose (`expo-notifications`) | Remote Expo Push (`user_devices`) |
|--------|-----------------------------------|-----------------------------------|
| Expo Go | Partial | Unstable / limited |
| EAS dev client | Full channels + exact alarms (Android) | Supported with projectId |
| EAS production | Full | Supported |

## One-time project setup

```bash
# from repo root (requires expo account)
cd apps/mobile
npx eas-cli login
npx eas-cli init   # creates projectId
```

Set in `apps/mobile/app.json` (or `app.config`):

```json
{
  "expo": {
    "extra": {
      "eas": {
        "projectId": "<uuid from eas init>"
      }
    }
  }
}
```

`eas.json` profile example (create when ready):

```json
{
  "cli": { "version": ">= 12.0.0" },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal"
    },
    "preview": {
      "distribution": "internal"
    },
    "production": {}
  }
}
```

```bash
npx eas-cli build --profile development --platform ios
npx eas-cli build --profile development --platform android
```

## Backend flag

Seed: `app_config.ff_push_trust = false`.

After device QA on EAS builds:

```sql
update public.app_config
set value = 'true'::jsonb
where key = 'ff_push_trust';
```

`issue-push` **skips claim** while the flag is false (does not burn outbox).

## Cron

Enable only after Vault secrets exist — see  
`supabase/migrations/20260803210000_issue_push_cron_comment.sql` (`*/15 * * * *`).

## Client token path

1. Notification permission (alert, not silent-only)
2. Android channels: `trust-alerts` (HIGH), `dose-reminders` (DEFAULT)
3. `Notifications.getExpoPushTokenAsync({ projectId })`
4. REST upsert `user_devices` (`user_id`, `expo_push_token`, `platform`, `is_active`)
5. Refresh on foreground + permission grant; deactivate on logout

## Deep links

Push `data.url`:

```text
vitaguard://products/{productId}/issues/{issueId}
```

Client maps to `/product/{productId}?issueId={issueId}` with auth `returnTo` if logged out.

## iOS interruption

- Trust remote: high priority, interruption level **active**
- **No** Critical Alerts entitlement in MVP
- Focus modes may delay delivery — same honesty posture as local dose copy

## Android channels

| Channel | Importance | Use |
|---------|------------|-----|
| `trust-alerts` | HIGH | Confirmed Trust remote |
| `dose-reminders` | DEFAULT | Local dose |

## QA checklist (short)

- [ ] EAS dev build, not Expo Go alone
- [ ] Permission grant → row in `user_devices`
- [ ] Confirmed link + watch on → outbox pending → `issue-push` → device notification
- [ ] Tap notification → product Trust section, issue highlighted
- [ ] Logged out cold start → OTP → `returnTo` product/issue
- [ ] watch off → pending suppressed at send (`watch_off`) or never enqueued
- [ ] Possible-only link → no outbox / no push
- [ ] Transient Expo error → `failed` + future `next_attempt_at` → later `sent`
- [ ] Concurrent workers → SKIP LOCKED, no double ticket for same row
