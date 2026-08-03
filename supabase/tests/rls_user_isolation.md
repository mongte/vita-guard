# RLS verification notes (PR2b user domain)

Owner-only RLS on user tables. Catalog remains deny-by-default (PR2a). Home hydrate stays RPC-only in PR2c — **no** `user_stack_items.select('*, products(*)')` grants.

## Tables / policies

| Table | authenticated | Notes |
|-------|---------------|-------|
| `profiles` | SELECT, UPDATE own | INSERT via `handle_new_user` on `auth.users`; no client DELETE |
| `user_stack_items` | CRUD own (`user_id = auth.uid()`) | KD30 interval columns; unique active product per user |
| `intake_logs` | CRUD own + stack ownership | Model A unique `(stack_item_id, taken_on)` |
| `user_devices` | CRUD own | unique `(user_id, expo_push_token)` |
| `pending_products` | SELECT/INSERT/UPDATE own | insert `open` only; update cancel only; guard trigger |
| `issue_notifications` | SELECT own | no client write; service/Edge claim path |

`definer_role` has SELECT on `profiles`, `user_stack_items`, `intake_logs` for PR2c `get_my_stack_today` (not client-facing), scoped with `USING (user_id = auth.uid())` so DEFINER bodies cannot cross-read other users.

## Manual checks — two-user isolation

Prerequisites: migrations applied; two auth users `user_a` / `user_b` with JWT sessions (or `set request.jwt.claim.sub` / `set role authenticated` patterns in SQL editor). Seed at least one `public.products` row as `service_role`.

### Setup (service_role)

```sql
-- product fixture
insert into public.products (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Isolation Fixture Product')
on conflict (id) do nothing;

-- create two users via Auth Admin / dashboard, capture UUIDs:
--   uid_a = ...
--   uid_b = ...
-- profiles should exist via on_auth_user_created trigger

-- as service_role: seed stack for A
insert into public.user_stack_items (id, user_id, product_id, started_at)
values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '<uid_a>',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  current_date
);
```

### (1) Stack isolation

As JWT for **user_a**:

```sql
select id, user_id from public.user_stack_items;
-- expect only rows where user_id = uid_a

insert into public.user_stack_items (user_id, product_id)
values ('<uid_b>', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
-- FAIL: RLS with check (or 0 rows inserted / 42501)
```

As JWT for **user_b**:

```sql
select * from public.user_stack_items
where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
-- expect 0 rows (not permission denied if SELECT granted — RLS filters)

update public.user_stack_items
set notes = 'pwned'
where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
-- expect 0 rows updated
```

### (2) Intake ownership (stack_item must belong to auth.uid())

As **user_a** (owns stack item):

```sql
insert into public.intake_logs (user_id, stack_item_id, taken_on, status)
values ('<uid_a>', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_date, 'taken');
-- OK

insert into public.intake_logs (user_id, stack_item_id, taken_on, status)
values ('<uid_a>', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_date, 'skipped');
-- FAIL: unique (stack_item_id, taken_on) — Model A
```

As **user_b** trying to log against A's stack:

```sql
insert into public.intake_logs (user_id, stack_item_id, taken_on, status)
values ('<uid_b>', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', current_date, 'taken');
-- FAIL: WITH CHECK stack ownership (even if user_id forged to uid_a, owner check fails)
```

### (3) Pending guard — no promote / matched_product_id

As **user_a**:

```sql
insert into public.pending_products (user_id, query_text, status)
values ('<uid_a>', 'unknown brand X', 'open');
-- OK

insert into public.pending_products (user_id, query_text, status, matched_product_id)
values (
  '<uid_a>', 'y', 'open',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
);
-- FAIL: RLS with check and/or pending_products_client_guard

insert into public.pending_products (user_id, query_text, status)
values ('<uid_a>', 'z', 'promoted');
-- FAIL

-- photo_path ownership (O1): foreign folder or mismatched id stem
insert into public.pending_products (
  id, user_id, query_text, status, photo_path
) values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '<uid_a>', 'foreign photo', 'open',
  '<uid_b>/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg'
);
-- FAIL: pending_products_client_guard (photo_path must start with auth.uid() prefix)

insert into public.pending_products (
  id, user_id, query_text, status, photo_path
) values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  '<uid_a>', 'wrong stem', 'open',
  '<uid_a>/not-the-pending-id.jpg'
);
-- FAIL: photo_path filename stem must equal pending id

insert into public.pending_products (
  id, user_id, query_text, status, photo_path
) values (
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  '<uid_a>', 'ok photo', 'open',
  '<uid_a>/dddddddd-dddd-dddd-dddd-dddddddddddd.jpg'
);
-- OK (when object may or may not exist; column only)

-- cancel path (only allowed client write)
update public.pending_products
set status = 'cancelled'
where user_id = '<uid_a>' and status = 'open'
returning id;
-- OK

-- metadata mutation on open row (before cancel)
update public.pending_products
set query_text = 'mutated'
where user_id = '<uid_a>' and status = 'open';
-- FAIL: guard requires open → cancelled only; metadata immutable

update public.pending_products
set status = 'promoted'
where user_id = '<uid_a>';
-- FAIL: guard trigger (and RLS with check — USING requires status=open;
--        WITH CHECK requires status=cancelled + null match/enrichment)
```

As **service_role** promote is allowed (no client policy needed; bypasses RLS):

```sql
update public.pending_products
set status = 'promoted',
    matched_product_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
where id = '<pending_id>';
-- OK as service_role
```

### (4) issue_notifications — select own, no client write

```sql
-- service_role enqueue
insert into public.issue_notifications (user_id, issue_id, product_id, stack_item_id)
values ('<uid_a>', '<issue_id>', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

-- as user_a
select * from public.issue_notifications;  -- own rows only

-- as user_b
select * from public.issue_notifications;  -- 0 rows for A's outbox

-- as user_a write attempt
insert into public.issue_notifications (user_id, issue_id, product_id)
values ('<uid_a>', '<issue_id>', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
-- FAIL: no INSERT privilege or no policy
```

### (5) Profile trigger + no catalog embed

```sql
-- after signup of new user
select user_id, timezone, locale from public.profiles where user_id = '<new_uid>';
-- timezone = Asia/Seoul, locale = ko-KR

-- authenticated must still lack products privilege (PR2a)
select * from public.products limit 1;
-- ERROR: permission denied for table products
```

### (6) Devices isolation

```sql
-- as user_a
insert into public.user_devices (user_id, expo_push_token, platform)
values ('<uid_a>', 'ExponentPushToken[aaa]', 'ios');
-- OK

-- as user_b
select * from public.user_devices where expo_push_token = 'ExponentPushToken[aaa]';
-- 0 rows
```

## Expected outcomes summary

| Scenario | Pass criteria |
|----------|---------------|
| Cross-user stack read/update | 0 rows |
| Intake on foreign stack_item | blocked |
| Second check-in same local day | unique violation |
| Client set promoted / matched_product_id | blocked |
| Client mutate pending metadata (non-cancel) | blocked |
| Client photo_path under foreign uid or wrong stem | blocked |
| Client photo_path `{auth.uid()}/{id}.ext` | allowed |
| Client cancel open pending | allowed |
| Outbox select cross-user | 0 rows |
| Outbox client write | denied |
| products SELECT as authenticated | permission denied |
| New auth user | profile row auto-created |
| Pre-existing auth.users at migrate | profiles backfilled |

## CI target (PR2c bundle — KD18)

Executable two-JWT / privilege asserts (track with PR2c SQL CI, not this PR):

- Two JWTs: 0 cross-user rows on stack / intake / devices / pending / outbox / profiles
- `authenticated` has **no SELECT privilege** on `public.products` (not merely empty RLS)
- Index `intake_logs_day_uidx` exists on `(stack_item_id, taken_on)`
- Trigger `pending_products_client_guard` exists; client UPDATE only open→cancelled
- Policy `pending_products_update_own` USING `status = 'open'` and WITH CHECK `status = 'cancelled'`
- Client cannot set `matched_product_id` / `enrichment` / `promoted`
