-- PR2a: Catalog + issues schema with RLS deny-by-default
-- Scope: extensions, products/claims/ingredients/source_links, issues/links,
--        ingest_runs, app_config. No user-domain tables (PR2b).
-- Catalog access is RPC-only (PR2c); clients get no SELECT policies/grants.

-- ---------------------------------------------------------------------------
-- Extensions (Supabase: schema "extensions" is on search_path)
-- ---------------------------------------------------------------------------
create extension if not exists "pgcrypto" with schema extensions;
create extension if not exists "pg_trgm" with schema extensions;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
-- Trigger functions execute as table owner; no EXECUTE grant needed for clients.

-- ---------------------------------------------------------------------------
-- definer_role (KD27) — role shell + catalog SELECT land in PR2a intentionally.
-- PR2c owns: SECURITY DEFINER RPC bodies, ownership transfer, user-table grants,
-- rpc_rate_buckets. Not over-privileged here (nologin, SELECT-only, no BYPASSRLS).
-- ---------------------------------------------------------------------------
do $$
begin
  create role definer_role nologin;
exception
  when duplicate_object then null;
end $$;

grant usage on schema public to definer_role;

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  brand_name text,
  manufacturer_name text,
  barcode text check (barcode is null or length(trim(barcode)) > 0),
  -- Adapter contract: missing barcode → NULL (not ''); empty string rejected.
  report_no text check (report_no is null or length(trim(report_no)) > 0),
  -- 품목제조신고번호 등; non-unique by default. Missing → NULL (not '').
  category text,
  daily_dose_text text,           -- 1일 섭취량 표시
  how_to_take_text text,          -- 섭취방법
  timing_text text,               -- 시점·간격 free-form fallback
  min_interval_hours numeric check (min_interval_hours is null or min_interval_hours > 0), -- KD30
  form text,
  image_url text,
  is_active boolean not null default true,
  is_searchable boolean not null default true,
  data_completeness smallint not null default 0 check (data_completeness between 0 and 100),
  content_hash text,
  search_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(brand_name, '') || ' ' ||
      coalesce(manufacturer_name, '')
    )
  ) stored,
  first_seen_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists products_barcode_uidx
  on public.products (barcode) where barcode is not null;
create index if not exists products_name_normalized_idx
  on public.products (name_normalized);
create index if not exists products_name_normalized_trgm_idx
  on public.products using gin (name_normalized gin_trgm_ops);
create index if not exists products_brand_lower_trgm_idx
  on public.products using gin ((lower(brand_name)) gin_trgm_ops);
create index if not exists products_search_tsv_idx
  on public.products using gin (search_tsv);
-- report_no: non-unique by default; Phase 0 may upgrade to UNIQUE WHERE report_no IS NOT NULL
create index if not exists products_report_no_idx
  on public.products (report_no) where report_no is not null;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- ingredients + product_ingredients
-- ---------------------------------------------------------------------------
create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  kind text,
  unit_standard text,
  created_at timestamptz not null default now(),
  unique (name_normalized)
);

create table if not exists public.product_ingredients (
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  amount_value numeric,
  amount_unit text,
  amount_text text,
  is_primary boolean not null default false,
  primary key (product_id, ingredient_id)
);

create index if not exists product_ingredients_ingredient_id_idx
  on public.product_ingredients (ingredient_id);

-- ---------------------------------------------------------------------------
-- product_claims
-- ---------------------------------------------------------------------------
create table if not exists public.product_claims (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  claim_text text not null,
  claim_code text,
  source_system text,
  created_at timestamptz not null default now()
);

create index if not exists product_claims_product_id_idx
  on public.product_claims (product_id);

-- ---------------------------------------------------------------------------
-- product_source_links (raw payloads; 90-day TTL default — KD22)
-- ---------------------------------------------------------------------------
create table if not exists public.product_source_links (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  source_system text not null,
  external_key text not null,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  last_seen_at timestamptz not null default now(),
  unique (source_system, external_key)
);

create index if not exists product_source_links_product_id_idx
  on public.product_source_links (product_id);

-- ---------------------------------------------------------------------------
-- issues + product_issue_links
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.issue_type as enum (
    'recall', 'sales_ban', 'non_compliance', 'other'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.issue_status as enum (
    'active', 'resolved', 'unknown'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  issue_type public.issue_type not null,
  status public.issue_status not null default 'active',
  title text not null,
  summary text,
  body text,
  source_system text not null,
  external_key text not null,
  source_url text,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  resolved_at timestamptz,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  content_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_system, external_key)
);

drop trigger if exists issues_set_updated_at on public.issues;
create trigger issues_set_updated_at
  before update on public.issues
  for each row execute function public.set_updated_at();

create table if not exists public.product_issue_links (
  product_id uuid not null references public.products(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  link_method text not null check (link_method in (
    'exact_report_no', 'exact_barcode', 'name_brand', 'llm', 'manual'
  )),
  confidence real not null default 1.0 check (confidence >= 0 and confidence <= 1),
  -- Required true for Possible UI / name_brand user-facing; exact_* / manual default true at link time
  manufacturer_matched boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (product_id, issue_id)
);

create index if not exists product_issue_links_issue_id_idx
  on public.product_issue_links (issue_id);
create index if not exists product_issue_links_method_idx
  on public.product_issue_links (link_method, confidence);

-- ---------------------------------------------------------------------------
-- ingest_runs (audit-only; no FK to products)
-- ---------------------------------------------------------------------------
create table if not exists public.ingest_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  source_system text,
  status text not null check (status in ('running', 'succeeded', 'failed', 'partial')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb not null default '{}'::jsonb,
  error_message text,
  meta jsonb not null default '{}'::jsonb
);

create index if not exists ingest_runs_job_started_idx
  on public.ingest_runs (job_name, started_at desc);
create index if not exists ingest_runs_status_idx
  on public.ingest_runs (status)
  where status = 'running';

-- ---------------------------------------------------------------------------
-- app_config (service write; client read via RPC in PR2c — KD28)
-- ---------------------------------------------------------------------------
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists app_config_set_updated_at on public.app_config;
create trigger app_config_set_updated_at
  before update on public.app_config
  for each row execute function public.set_updated_at();

-- Seed MVP feature flags (idempotent)
insert into public.app_config (key, value) values
  ('ff_llm_match_assist', 'false'::jsonb),
  ('ff_llm_issue_link', 'false'::jsonb),
  ('ff_ocr_enabled', 'false'::jsonb),
  ('ff_push_trust', 'false'::jsonb),
  ('ff_anon_search', 'false'::jsonb),
  ('match_rerank_epsilon', '0.08'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- RLS: enable on all catalog/issue tables.
-- No policies for anon/authenticated ⇒ deny (service_role bypasses RLS).
-- definer_role gets SELECT policies so PR2c SECURITY DEFINER RPCs work under RLS.
-- KD20: clients never SELECT catalog directly.
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.ingredients enable row level security;
alter table public.product_ingredients enable row level security;
alter table public.product_claims enable row level security;
alter table public.product_source_links enable row level security;
alter table public.issues enable row level security;
alter table public.product_issue_links enable row level security;
alter table public.ingest_runs enable row level security;
alter table public.app_config enable row level security;

-- definer_role SELECT policies (not for authenticated/anon)
drop policy if exists products_definer_select on public.products;
create policy products_definer_select on public.products
  for select to definer_role using (true);

drop policy if exists ingredients_definer_select on public.ingredients;
create policy ingredients_definer_select on public.ingredients
  for select to definer_role using (true);

drop policy if exists product_ingredients_definer_select on public.product_ingredients;
create policy product_ingredients_definer_select on public.product_ingredients
  for select to definer_role using (true);

drop policy if exists product_claims_definer_select on public.product_claims;
create policy product_claims_definer_select on public.product_claims
  for select to definer_role using (true);

drop policy if exists issues_definer_select on public.issues;
create policy issues_definer_select on public.issues
  for select to definer_role using (true);

drop policy if exists product_issue_links_definer_select on public.product_issue_links;
create policy product_issue_links_definer_select on public.product_issue_links
  for select to definer_role using (true);

drop policy if exists app_config_definer_select on public.app_config;
create policy app_config_definer_select on public.app_config
  for select to definer_role using (true);

-- product_source_links / ingest_runs: no client or definer policies (service only)

-- ---------------------------------------------------------------------------
-- Grants: revoke client defaults; definer_role SELECT on catalog only.
-- product_source_links / ingest_runs: service-role only (raw / audit).
-- ---------------------------------------------------------------------------
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.ingredients from public, anon, authenticated;
revoke all on table public.product_ingredients from public, anon, authenticated;
revoke all on table public.product_claims from public, anon, authenticated;
revoke all on table public.product_source_links from public, anon, authenticated;
revoke all on table public.issues from public, anon, authenticated;
revoke all on table public.product_issue_links from public, anon, authenticated;
revoke all on table public.ingest_runs from public, anon, authenticated;
revoke all on table public.app_config from public, anon, authenticated;

-- definer_role: catalog SELECT for future SECURITY DEFINER RPCs (PR2c)
grant select on table public.products to definer_role;
grant select on table public.ingredients to definer_role;
grant select on table public.product_ingredients to definer_role;
grant select on table public.product_claims to definer_role;
grant select on table public.issues to definer_role;
grant select on table public.product_issue_links to definer_role;
grant select on table public.app_config to definer_role;
-- Explicitly no SELECT on product_source_links (raw_payload) or ingest_runs
-- Raw issue payloads are service_role-only (defense-in-depth vs sloppy DEFINER body)
revoke select (raw_payload, raw_payload_expires_at) on public.issues from definer_role;

-- service_role retains full access via Supabase defaults / bypasses RLS
grant all on table public.products to service_role;
grant all on table public.ingredients to service_role;
grant all on table public.product_ingredients to service_role;
grant all on table public.product_claims to service_role;
grant all on table public.product_source_links to service_role;
grant all on table public.issues to service_role;
grant all on table public.product_issue_links to service_role;
grant all on table public.ingest_runs to service_role;
grant all on table public.app_config to service_role;

-- Default privileges: apply for migration owner roles used on Supabase.
-- Per-table REVOKE above remains the source of truth for this migration.
do $$
begin
  execute 'alter default privileges for role postgres in schema public
    revoke all on tables from public, anon, authenticated';
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    execute 'alter default privileges for role supabase_admin in schema public
      revoke all on tables from public, anon, authenticated';
  end if;
end $$;
