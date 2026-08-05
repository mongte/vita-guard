# QA checklist — Trust remote push (PR9)

**Target:** EAS dev/production build (not Expo Go alone).  
**Contract:** wiki [[Trust-Watch]] · [[Ops-푸시-EAS]] — Push strategy, outbox claim/lease, Confirmed-only, `watch_enabled`.

See also: [ops/eas-push.md](./ops/eas-push.md).

## Prerequisites

- [ ] `eas init` projectId in app config
- [ ] Migration `claim_issue_notifications` applied
- [ ] Edge `issue-push` deployed; `CRON_SECRET` set
- [ ] `app_config.ff_push_trust=true` for send tests
- [ ] Test user with stack item `watch_enabled=true` + Confirmed link fixture

## Device registration

- [ ] Login on device → `user_devices` row with Expo token, `is_active=true`
- [ ] Foreground app → `last_seen_at` refreshed
- [ ] Logout → devices `is_active=false`
- [ ] Android: channels `trust-alerts` + `dose-reminders` exist

## Suppress rules

- [ ] Possible-only link → no enqueue / no push
- [ ] `watch_enabled=false` → no enqueue; if pending already, send path → `suppressed` (`watch_off`)
- [ ] Issue `resolved` → send path → `suppressed` (`issue_resolved`)
- [ ] No device → defer pending (30m) until 7d expire → `expired_7d`

## Claim / lease / retry

- [ ] `claim_issue_notifications` sets `status=sending` + lease
- [ ] Concurrent second worker gets different rows (SKIP LOCKED)
- [ ] Stale `sending` past lease → reclaim as `failed` then re-claim
- [ ] Transient fail → `failed`, `attempt_count+1`, `next_attempt_at` future
- [ ] attempt ≥5 → `suppressed` (`max_attempts`)
- [ ] Success → `sent` + `expo_ticket_id` + `sent_at`
- [ ] DeviceNotRegistered → `suppressed` + device deactivated

## Deep link

- [ ] Notification body Korean (no medical command tone)
- [ ] Tap → `/product/:id` Trust section; `issueId` highlighted
- [ ] Cold start logged out → OTP → restore product/issue (`returnTo`)

## iOS / Android notes

- [ ] iOS: not Critical Alert; works under default Focus (may delay)
- [ ] Android: HIGH channel heads-up for Trust
