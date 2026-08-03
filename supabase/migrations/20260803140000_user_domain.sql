-- PR2b: User domain + owner RLS + intake uniques + pending guard + push outbox
-- Depends on PR2a (catalog/issues). Does NOT add match_products RPCs (PR2c).
-- Scope: profiles (+ auth.users trigger), user_stack_items (KD30), intake_logs (Model A),
--        user_devices, pending_products (client cancel-only), issue_notifications outbox.
-- No client SELECT on products / no embed grants (KD20).

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'ko-KR',
  timezone text not null default 'Asia/Seoul', -- KD26: taken_on calendar day TZ
  disclaimer_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create profile on signup (email OTP primary path)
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

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for any pre-existing auth.users (hosted project may already have rows)
insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- user_stack_items (My Stack + KD30 interval)
-- ---------------------------------------------------------------------------
create table if not exists public.user_stack_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  started_at date,
  schedule_times time[] not null default '{}',
  -- 0=Sunday … 6=Saturday (JS Date.getDay())
  schedule_days int[] not null default '{0,1,2,3,4,5,6}',
  dose_label text,
  -- KD30 structured interval (user override; null = inherit product.min_interval_hours)
  min_interval_hours numeric check (min_interval_hours is null or min_interval_hours > 0),
  interval_guidance_text text,
  -- post-taken soft guard; default false (less surprise silent alarms)
  suppress_alarms_within_interval boolean not null default false,
  watch_enabled boolean not null default true,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_stack_items_schedule_days_valid check (
    schedule_days <@ array[0,1,2,3,4,5,6]::int[]
  )
);

create unique index if not exists user_stack_active_product_uidx
  on public.user_stack_items (user_id, product_id) where is_active = true;
create index if not exists user_stack_watch_product_idx
  on public.user_stack_items (product_id)
  where is_active = true and watch_enabled = true;
create index if not exists user_stack_items_user_id_idx
  on public.user_stack_items (user_id)
  where is_active = true;

drop trigger if exists user_stack_items_set_updated_at on public.user_stack_items;
create trigger user_stack_items_set_updated_at
  before update on public.user_stack_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- intake_logs — Model A: one row per stack item per local calendar day
-- ---------------------------------------------------------------------------
create table if not exists public.intake_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stack_item_id uuid not null references public.user_stack_items(id) on delete cascade,
  taken_on date not null, -- local calendar day in profiles.timezone (KD26)
  taken_at timestamptz not null default now(),
  status text not null default 'taken' check (status in ('taken', 'skipped')),
  source text not null default 'manual' check (source in ('manual', 'alarm', 'widget')),
  client_id uuid, -- offline queue idempotency
  created_at timestamptz not null default now()
);

create unique index if not exists intake_logs_client_id_uidx
  on public.intake_logs (user_id, client_id) where client_id is not null;
-- One row per stack item per local day (taken or skipped)
create unique index if not exists intake_logs_day_uidx
  on public.intake_logs (stack_item_id, taken_on);
create index if not exists intake_logs_user_taken_on_idx
  on public.intake_logs (user_id, taken_on);

-- ---------------------------------------------------------------------------
-- user_devices (Expo push tokens)
-- ---------------------------------------------------------------------------
create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);

create index if not exists user_devices_user_active_idx
  on public.user_devices (user_id)
  where is_active = true;

-- ---------------------------------------------------------------------------
-- pending_products (unmatched submit; promote is service-role only)
-- ---------------------------------------------------------------------------
create table if not exists public.pending_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  query_text text,
  barcode text,
  ocr_text text,
  photo_path text,
  status text not null default 'open'
    check (status in (
      'open', 'cancelled', 'enriching', 'needs_review',
      'promoted', 'rejected', 'duplicate'
    )),
  matched_product_id uuid references public.products(id),
  enrichment jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pending_products_user_id_idx
  on public.pending_products (user_id);
create index if not exists pending_products_status_idx
  on public.pending_products (status)
  where status in ('open', 'enriching', 'needs_review');

drop trigger if exists pending_products_set_updated_at on public.pending_products;
create trigger pending_products_set_updated_at
  before update on public.pending_products
  for each row execute function public.set_updated_at();

-- Client path: insert open (null match/enrichment); update open → cancelled only.
-- Service role bypasses RLS and is exempt from this trigger (BYPASSRLS not required —
-- we key off current_user / jwt role).
create or replace function public.pending_products_client_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text;
begin
  -- service_role / postgres / supabase_admin may promote / set match / enrichment
  jwt_role := coalesce(
    auth.jwt() ->> 'role',
    current_setting('request.jwt.claim.role', true),
    current_user
  );
  if jwt_role in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status is distinct from 'open' then
      raise exception 'pending_products: clients may only insert status=open'
        using errcode = '42501';
    end if;
    if new.matched_product_id is not null then
      raise exception 'pending_products: clients cannot set matched_product_id'
        using errcode = '42501';
    end if;
    if new.enrichment is not null then
      raise exception 'pending_products: clients cannot set enrichment'
        using errcode = '42501';
    end if;
    -- Force owner on insert
    if new.user_id is distinct from auth.uid() then
      raise exception 'pending_products: user_id must equal auth.uid()'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE: clients may only cancel own open rows (status open → cancelled).
  -- Metadata is immutable; no promote / match / enrichment / reassignment.
  if old.user_id is distinct from auth.uid() then
    raise exception 'pending_products: not owner'
      using errcode = '42501';
  end if;
  if not (old.status = 'open' and new.status = 'cancelled') then
    raise exception
      'pending_products: clients may only change status open → cancelled (got % → %)',
      old.status, new.status
      using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'pending_products: cannot reassign user_id'
      using errcode = '42501';
  end if;
  if new.matched_product_id is distinct from old.matched_product_id
     or new.matched_product_id is not null then
    raise exception 'pending_products: clients cannot set matched_product_id'
      using errcode = '42501';
  end if;
  if new.enrichment is distinct from old.enrichment
     or new.enrichment is not null then
    raise exception 'pending_products: clients cannot set enrichment'
      using errcode = '42501';
  end if;
  -- Immutable submit metadata (cancel is the only allowed client write)
  if new.query_text is distinct from old.query_text
     or new.barcode is distinct from old.barcode
     or new.ocr_text is distinct from old.ocr_text
     or new.photo_path is distinct from old.photo_path then
    raise exception 'pending_products: clients cannot mutate submit metadata on update'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.pending_products_client_guard() from public, anon, authenticated;

drop trigger if exists pending_products_client_guard on public.pending_products;
create trigger pending_products_client_guard
  before insert or update on public.pending_products
  for each row execute function public.pending_products_client_guard();

-- ---------------------------------------------------------------------------
-- issue_notifications (Confirmed-only push outbox)
-- status + next_attempt_at + sending lease (claim sets status=sending + lease window)
-- ---------------------------------------------------------------------------
create table if not exists public.issue_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  stack_item_id uuid references public.user_stack_items(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'suppressed')),
  attempt_count int not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  suppress_reason text,
  expo_ticket_id text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, issue_id, product_id)
);

-- Claim path: pending|failed (and stale sending) where next_attempt_at <= now()
create index if not exists issue_notifications_claim_idx
  on public.issue_notifications (status, next_attempt_at, created_at)
  where status in ('pending', 'failed', 'sending');
create index if not exists issue_notifications_user_id_idx
  on public.issue_notifications (user_id);

-- ---------------------------------------------------------------------------
-- RLS enable (all user tables)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_stack_items enable row level security;
alter table public.intake_logs enable row level security;
alter table public.user_devices enable row level security;
alter table public.pending_products enable row level security;
alter table public.issue_notifications enable row level security;

-- ---------------------------------------------------------------------------
-- profiles policies — owner select/update; insert via trigger (security definer)
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- No client INSERT/DELETE: signup trigger + account-delete edge (service)

-- definer_role SELECT for get_my_stack_today (PR2c)
-- Scoped to JWT subject so future sloppy DEFINER bodies cannot cross-read all users.
-- auth.uid() is preserved inside SECURITY DEFINER (role changes; JWT claims do not).
drop policy if exists profiles_definer_select on public.profiles;
create policy profiles_definer_select on public.profiles
  for select to definer_role
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- user_stack_items — owner CRUD; no product embed (select columns only via REST)
-- ---------------------------------------------------------------------------
drop policy if exists user_stack_items_select_own on public.user_stack_items;
create policy user_stack_items_select_own on public.user_stack_items
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists user_stack_items_insert_own on public.user_stack_items;
create policy user_stack_items_insert_own on public.user_stack_items
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists user_stack_items_update_own on public.user_stack_items;
create policy user_stack_items_update_own on public.user_stack_items
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists user_stack_items_delete_own on public.user_stack_items;
create policy user_stack_items_delete_own on public.user_stack_items
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists user_stack_items_definer_select on public.user_stack_items;
create policy user_stack_items_definer_select on public.user_stack_items
  for select to definer_role
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- intake_logs — owner + stack_item ownership (IDOR guard)
-- ---------------------------------------------------------------------------
drop policy if exists intake_logs_select_own on public.intake_logs;
create policy intake_logs_select_own on public.intake_logs
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists intake_logs_insert_own on public.intake_logs;
create policy intake_logs_insert_own on public.intake_logs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.user_stack_items s
      where s.id = stack_item_id
        and s.user_id = auth.uid()
    )
  );

drop policy if exists intake_logs_update_own on public.intake_logs;
create policy intake_logs_update_own on public.intake_logs
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.user_stack_items s
      where s.id = stack_item_id
        and s.user_id = auth.uid()
    )
  );

drop policy if exists intake_logs_delete_own on public.intake_logs;
create policy intake_logs_delete_own on public.intake_logs
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists intake_logs_definer_select on public.intake_logs;
create policy intake_logs_definer_select on public.intake_logs
  for select to definer_role
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- user_devices — owner CRUD
-- ---------------------------------------------------------------------------
drop policy if exists user_devices_select_own on public.user_devices;
create policy user_devices_select_own on public.user_devices
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists user_devices_insert_own on public.user_devices;
create policy user_devices_insert_own on public.user_devices
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists user_devices_update_own on public.user_devices;
create policy user_devices_update_own on public.user_devices
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists user_devices_delete_own on public.user_devices;
create policy user_devices_delete_own on public.user_devices
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- pending_products — owner select/insert/update; delete none (cancel via status)
-- Guard trigger enforces open-only insert + open→cancelled update.
-- ---------------------------------------------------------------------------
drop policy if exists pending_products_select_own on public.pending_products;
create policy pending_products_select_own on public.pending_products
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists pending_products_insert_own on public.pending_products;
create policy pending_products_insert_own on public.pending_products
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and matched_product_id is null
    and enrichment is null
  );

-- Cancel-only at RLS layer (defense in depth with pending_products_client_guard)
drop policy if exists pending_products_update_own on public.pending_products;
create policy pending_products_update_own on public.pending_products
  for update to authenticated
  using (user_id = auth.uid() and status = 'open')
  with check (
    user_id = auth.uid()
    and status = 'cancelled'
    and matched_product_id is null
    and enrichment is null
  );

-- ---------------------------------------------------------------------------
-- issue_notifications — owner select only; writes via service_role / Edge
-- ---------------------------------------------------------------------------
drop policy if exists issue_notifications_select_own on public.issue_notifications;
create policy issue_notifications_select_own on public.issue_notifications
  for select to authenticated
  using (user_id = auth.uid());

-- No insert/update/delete policies for authenticated

-- ---------------------------------------------------------------------------
-- Grants: client DML on user tables only; no product/catalog embed grants.
-- definer_role: SELECT on profiles / stack / intake for PR2c stack RPC.
-- ---------------------------------------------------------------------------
revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.user_stack_items from public, anon, authenticated;
revoke all on table public.intake_logs from public, anon, authenticated;
revoke all on table public.user_devices from public, anon, authenticated;
revoke all on table public.pending_products from public, anon, authenticated;
revoke all on table public.issue_notifications from public, anon, authenticated;

grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.user_stack_items to authenticated;
grant select, insert, update, delete on table public.intake_logs to authenticated;
grant select, insert, update, delete on table public.user_devices to authenticated;
grant select, insert, update on table public.pending_products to authenticated;
grant select on table public.issue_notifications to authenticated;

-- PR2c stack RPC reads (no client product embed grants here)
grant select on table public.profiles to definer_role;
grant select on table public.user_stack_items to definer_role;
grant select on table public.intake_logs to definer_role;

grant all on table public.profiles to service_role;
grant all on table public.user_stack_items to service_role;
grant all on table public.intake_logs to service_role;
grant all on table public.user_devices to service_role;
grant all on table public.pending_products to service_role;
grant all on table public.issue_notifications to service_role;

-- Explicit: authenticated still has no SELECT on public.products (PR2a).
-- Do not grant products embed for PostgREST `user_stack_items.select('*, products(*)')`.
