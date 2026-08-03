-- PR2c CI stub: privilege + owner asserts for definer_role RPCs
-- Run as superuser / migration role after applying migrations.
-- Exit criteria: zero rows from the "failures" queries below.
--
-- Wire-up (future): supabase db execute -f scripts/ci/assert_rpc_grants.sql
--   or pgTAP / GitHub Action step once hosted DB is available in CI.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 1) authenticated must NOT have SELECT on catalog products (KD20)
-- ---------------------------------------------------------------------------
do $$
begin
  if has_table_privilege('authenticated', 'public.products', 'SELECT') then
    raise exception 'FAIL: authenticated has SELECT on public.products';
  end if;
  if has_table_privilege('anon', 'public.products', 'SELECT') then
    raise exception 'FAIL: anon has SELECT on public.products';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2) RPC owners must be definer_role
-- ---------------------------------------------------------------------------
do $$
declare
  bad text;
begin
  select string_agg(p.proname || '→' || r.rolname, ', ' order by p.proname)
  into bad
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_roles r on r.oid = p.proowner
  where n.nspname = 'public'
    and p.proname in (
      'match_products',
      'get_product_detail',
      'get_my_stack_today',
      'get_app_config',
      'assert_rpc_rate_limit'
    )
    and r.rolname is distinct from 'definer_role';

  if bad is not null then
    raise exception 'FAIL: RPC owner mismatch: %', bad;
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'match_products'
  ) then
    raise exception 'FAIL: match_products missing';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) EXECUTE: authenticated yes; anon no (KD29)
-- ---------------------------------------------------------------------------
do $$
begin
  if not has_function_privilege(
    'authenticated',
    'public.match_products(text, text, text[], int, real)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated missing EXECUTE on match_products';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.get_product_detail(uuid)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated missing EXECUTE on get_product_detail';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.get_my_stack_today(date)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated missing EXECUTE on get_my_stack_today';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.get_app_config()',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated missing EXECUTE on get_app_config';
  end if;

  if has_function_privilege(
    'anon',
    'public.match_products(text, text, text[], int, real)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: anon must not EXECUTE match_products (ff_anon_search OFF)';
  end if;

  if has_function_privilege(
    'authenticated',
    'public.assert_rpc_rate_limit(text, int, interval)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated must not EXECUTE assert_rpc_rate_limit';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) definer_role must not select issues.raw_payload (defense in depth)
-- ---------------------------------------------------------------------------
do $$
begin
  if has_column_privilege('definer_role', 'public.issues', 'raw_payload', 'SELECT') then
    raise exception 'FAIL: definer_role can SELECT issues.raw_payload';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5) rpc_rate_buckets: no client access
-- ---------------------------------------------------------------------------
do $$
begin
  if has_table_privilege('authenticated', 'public.rpc_rate_buckets', 'SELECT')
     or has_table_privilege('authenticated', 'public.rpc_rate_buckets', 'INSERT')
     or has_table_privilege('anon', 'public.rpc_rate_buckets', 'SELECT') then
    raise exception 'FAIL: client privilege on rpc_rate_buckets';
  end if;
end $$;

select 'assert_rpc_grants: OK' as status;
