-- PR2c CI stub: privilege + owner + SECURITY DEFINER asserts for definer_role RPCs
-- Run as superuser / migration role after applying migrations.
-- Exit criteria: zero exceptions from the DO blocks below.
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
-- 2) RPC owners must be definer_role + SECURITY DEFINER
-- ---------------------------------------------------------------------------
do $$
declare
  bad text;
  r record;
begin
  select string_agg(p.proname || '→' || rol.rolname, ', ' order by p.proname)
  into bad
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_roles rol on rol.oid = p.proowner
  where n.nspname = 'public'
    and p.proname in (
      'match_products',
      'get_product_detail',
      'get_my_stack_today',
      'get_app_config',
      'assert_rpc_rate_limit'
    )
    and rol.rolname is distinct from 'definer_role';

  if bad is not null then
    raise exception 'FAIL: RPC owner mismatch: %', bad;
  end if;

  for r in
    select p.proname, p.prosecdef
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'match_products',
        'get_product_detail',
        'get_my_stack_today',
        'get_app_config',
        'assert_rpc_rate_limit'
      )
  loop
    if not r.prosecdef then
      raise exception 'FAIL: % is not SECURITY DEFINER', r.proname;
    end if;
  end loop;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'match_products'
  ) then
    raise exception 'FAIL: match_products missing';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) EXECUTE matrix: authenticated yes on client RPCs; anon no everywhere
-- ---------------------------------------------------------------------------
do $$
declare
  client_sigs text[] := array[
    'public.match_products(text, text, text[], int, real)',
    'public.get_product_detail(uuid)',
    'public.get_my_stack_today(date)',
    'public.get_app_config()'
  ];
  sig text;
begin
  foreach sig in array client_sigs
  loop
    if not has_function_privilege('authenticated', sig, 'EXECUTE') then
      raise exception 'FAIL: authenticated missing EXECUTE on %', sig;
    end if;
    if has_function_privilege('anon', sig, 'EXECUTE') then
      raise exception 'FAIL: anon must not EXECUTE % (ff_anon_search OFF)', sig;
    end if;
  end loop;

  if has_function_privilege(
    'authenticated',
    'public.assert_rpc_rate_limit(text, int)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: authenticated must not EXECUTE assert_rpc_rate_limit';
  end if;

  if has_function_privilege(
    'anon',
    'public.assert_rpc_rate_limit(text, int)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: anon must not EXECUTE assert_rpc_rate_limit';
  end if;

  -- normalize_barcode is internal (definer only)
  if has_function_privilege(
    'authenticated',
    'public.normalize_barcode(text)',
    'EXECUTE'
  ) or has_function_privilege(
    'anon',
    'public.normalize_barcode(text)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: clients must not EXECUTE normalize_barcode';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Bodies must never reference raw_payload; stack RPC must scope user_id
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.proname, p.prosrc
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'match_products',
        'get_product_detail',
        'get_my_stack_today',
        'get_app_config',
        'assert_rpc_rate_limit'
      )
  loop
    if r.prosrc ~* 'raw_payload' then
      raise exception 'FAIL: % prosrc references raw_payload', r.proname;
    end if;
  end loop;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_my_stack_today'
      and p.prosrc ~ 'user_id = uid'
  ) then
    raise exception 'FAIL: get_my_stack_today prosrc missing user_id = uid scope';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5) definer_role must not select issues.raw_payload (defense in depth)
-- ---------------------------------------------------------------------------
do $$
begin
  if has_column_privilege('definer_role', 'public.issues', 'raw_payload', 'SELECT') then
    raise exception 'FAIL: definer_role can SELECT issues.raw_payload';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6) rpc_rate_buckets: no client access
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
