# issue_notifications reopen upsert tests (PR8)

Normative contract from design § Outbox upsert & reopen.

**PR8 scope:** enqueue + reopen decision only. No Expo send (PR9).

Offline pure-logic coverage: `scripts/test-issue-link.ts` (run with `pnpm --dir scripts test:issue-link`).

## Unique key

`(user_id, issue_id, product_id)`

## Enqueue conditions (all required)

1. `issues.status = 'active'`
2. Link is Confirmed push-eligible:
   - `exact_report_no` confidence ≥ 0.95, or
   - `exact_barcode` confidence ≥ 0.99, or
   - `manual` (confidence fixed 1.0)
3. Stack `is_active` and `watch_enabled`
4. Upsert / reopen rules below (never blind INSERT spam)
5. Device optional at enqueue time (pending up to 7d → suppressed `no_device` is PR9)

## Reopen predicates

When a row already exists with status in `sent | suppressed | failed`, reopen to `pending` **only if**:

| Predicate | Meaning |
|-----------|---------|
| `resolved_to_active` | Prior issue status was `resolved`, this sync sets `active` |
| `content_hash_changed` | `issues.content_hash` differs from previous row |

Reset on reopen: `attempt_count=0`, `next_attempt_at=now()`, clear `suppress_reason`, `error_message`, `expo_ticket_id`, `sent_at`.

## No-spam cases

| Existing status | Reopen predicate? | Expected |
|-----------------|-------------------|----------|
| `pending` | any | **no-op** (already in flight) |
| `sending` | any | **no-op** (lease held; PR9 reclaim) |
| `sent` | false | **no-op** |
| `suppressed` | false | **no-op** |
| `failed` | false | **no-op** |
| `sent` | resolved→active | → `pending` once |
| `failed` | content_hash changed | → `pending` |

Second sync of same active Confirmed issue without predicates must **not** create a second notification.

## Possible / ops_only

- `name_brand` Possible (`manufacturer_matched=true`, conf ≥ 0.80): **never** enqueue
- ops_only / llm: **never** enqueue
- `watch_enabled=false`: **never** enqueue

## SQL sketch (service role)

```sql
insert into public.issue_notifications (
  user_id, issue_id, product_id, stack_item_id,
  status, attempt_count, next_attempt_at
)
values ($user, $issue, $product, $stack, 'pending', 0, now())
on conflict (user_id, issue_id, product_id) do update
set
  status = 'pending',
  attempt_count = 0,
  next_attempt_at = now(),
  suppress_reason = null,
  error_message = null,
  expo_ticket_id = null,
  sent_at = null,
  stack_item_id = excluded.stack_item_id
where
  issue_notifications.status in ('sent', 'suppressed', 'failed')
  and (
    $issue_status_transition = 'resolved_to_active'
    or $issue_content_hash_changed
  );
```

Implementation: pure decisions in `supabase/functions/_shared/adapters/issue_outbox.ts`; writers in `issues-sync` and `scripts/manual-link-issue.ts`.

## Fixture checklist (PR8/PR9 hard gate)

- [x] report_no → Confirmed link + enqueue-eligible (`test-issue-link.ts`)
- [x] ambiguous name-only / wrong mfr → no Confirmed push
- [x] watch off → no pending
- [x] resolved→active re-notifies once (decision)
- [x] second sync no spam
- [ ] transient fail → `failed` + backoff → claim `sent` without double ticket (**PR9 claim worker**)

## Manual SQL smoke (optional, against local Supabase)

```sql
-- Assume fixtures seeded: issue A active, product P, user U stack watch on, link Confirmed.
-- 1) First enqueue → 1 pending
-- 2) Re-run enqueue without reopen → still 1 pending
-- 3) Mark sent; re-run without reopen → still 1 sent
-- 4) Mark issue resolved then active; re-run → 1 pending (reopen)
```
