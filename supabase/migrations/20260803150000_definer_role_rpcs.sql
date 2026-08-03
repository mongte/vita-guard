-- PR2c: definer_role SECURITY DEFINER RPCs + in-RPC rate limit
-- Depends on PR2a (catalog/issues + definer_role shell) and PR2b (user domain).
-- Scope: normalize_barcode, rpc_rate_buckets, assert_rpc_rate_limit,
--        match_products, get_product_detail, get_my_stack_today, get_app_config.
-- KD20/27/28/29: RPC-only catalog; owner = definer_role; authenticated EXECUTE only.
-- No raw_payload exposure. Trust confirmed + possible (manufacturer_matched).

-- ---------------------------------------------------------------------------
-- Tighten definer user-table RLS (defense in depth; also set in PR2b)
-- Catalog policies stay USING (true) — search must see all searchable products.
-- ---------------------------------------------------------------------------
drop policy if exists profiles_definer_select on public.profiles;
create policy profiles_definer_select on public.profiles
  for select to definer_role
  using (user_id = auth.uid());

drop policy if exists user_stack_items_definer_select on public.user_stack_items;
create policy user_stack_items_definer_select on public.user_stack_items
  for select to definer_role
  using (user_id = auth.uid());

drop policy if exists intake_logs_definer_select on public.intake_logs;
create policy intake_logs_definer_select on public.intake_logs
  for select to definer_role
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- normalize_barcode (internal helper for match_products; not client RPC surface)
-- ---------------------------------------------------------------------------
create or replace function public.normalize_barcode(input text)
returns text
language sql
immutable
parallel safe
set search_path = public
as $$
  select nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '');
$$;

revoke all on function public.normalize_barcode(text) from public, anon, authenticated;
grant execute on function public.normalize_barcode(text) to definer_role;
-- No EXECUTE for authenticated/anon — share TS normalize on the client if needed.

-- ---------------------------------------------------------------------------
-- rpc_rate_buckets + assert_rpc_rate_limit
-- Quotas: 60 match_products / user / calendar hour, 120 get_product_detail / user / calendar hour
-- Window = date_trunc('hour', now()) — calendar-hour bucket, NOT a sliding/rolling hour.
-- Boundary burst can approach ~2× if clients hammer both sides of the hour (accepted MVP).
-- ---------------------------------------------------------------------------
create table if not exists public.rpc_rate_buckets (
  user_id uuid not null references auth.users(id) on delete cascade,
  rpc_name text not null,
  window_start timestamptz not null,
  call_count int not null default 0,
  primary key (user_id, rpc_name, window_start)
);

-- RLS: deny all for authenticated/anon (definer only)
alter table public.rpc_rate_buckets enable row level security;

drop policy if exists rpc_rate_buckets_definer_select on public.rpc_rate_buckets;
create policy rpc_rate_buckets_definer_select on public.rpc_rate_buckets
  for select to definer_role
  using (user_id = auth.uid());

drop policy if exists rpc_rate_buckets_definer_insert on public.rpc_rate_buckets;
create policy rpc_rate_buckets_definer_insert on public.rpc_rate_buckets
  for insert to definer_role
  with check (user_id = auth.uid());

drop policy if exists rpc_rate_buckets_definer_update on public.rpc_rate_buckets;
create policy rpc_rate_buckets_definer_update on public.rpc_rate_buckets
  for update to definer_role
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on table public.rpc_rate_buckets from public, anon, authenticated;
grant select, insert, update on table public.rpc_rate_buckets to definer_role;
grant all on table public.rpc_rate_buckets to service_role;

-- Drop any prior overload that accepted unused p_window
drop function if exists public.assert_rpc_rate_limit(text, int, interval);

create or replace function public.assert_rpc_rate_limit(
  p_rpc text,
  p_limit int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  -- Calendar-hour bucket start (not sliding window)
  win timestamptz := date_trunc('hour', now());
  cnt int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.rpc_rate_buckets (user_id, rpc_name, window_start, call_count)
  values (uid, p_rpc, win, 1)
  on conflict (user_id, rpc_name, window_start)
  do update set call_count = public.rpc_rate_buckets.call_count + 1
  returning call_count into cnt;
  if cnt > p_limit then
    raise exception 'rate_limit_exceeded' using errcode = 'P0001';
  end if;
end;
$$;

alter function public.assert_rpc_rate_limit(text, int) owner to definer_role;
revoke all on function public.assert_rpc_rate_limit(text, int)
  from public, anon, authenticated;
-- Internal only: called from other definer_role RPCs (owner execute path)

-- ---------------------------------------------------------------------------
-- match_products — exclusive barcode → exact_name → fuzzy/ocr
-- VOLATILE: writes rate bucket (cannot be STABLE)
-- search_path includes extensions for pg_trgm similarity / %
-- ---------------------------------------------------------------------------
create or replace function public.match_products(
  query_text text default null,
  query_barcode text default null,
  ocr_tokens text[] default null,
  match_limit int default 20,
  min_score real default 0.15
)
returns table (
  product_id uuid,
  name text,
  brand_name text,
  manufacturer_name text,
  barcode text,
  report_no text,
  match_method text,
  score real
)
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  q_barcode text := public.normalize_barcode(query_barcode);
  q_norm text := nullif(lower(trim(coalesce(query_text, ''))), '');
  lim int := least(greatest(coalesce(match_limit, 20), 1), 50);
  has_ocr boolean := (ocr_tokens is not null and cardinality(ocr_tokens) > 0);
begin
  perform public.assert_rpc_rate_limit('match_products', 60);

  -- 1) barcode exact — exclusive; no fall-through on miss
  if q_barcode is not null then
    return query
      select p.id, p.name, p.brand_name, p.manufacturer_name, p.barcode, p.report_no,
             'barcode'::text, 1.0::real
      from public.products p
      where p.barcode = q_barcode
        and p.is_active = true
        and p.is_searchable = true
      limit 1;
    return;
  end if;

  -- 2) exact normalized name — exclusive if any hit (may be multi-manufacturer)
  -- Only when q_norm is long enough to be a real name (short strings skip exclusive exact)
  if q_norm is not null and char_length(q_norm) >= 2 then
    return query
      select p.id, p.name, p.brand_name, p.manufacturer_name, p.barcode, p.report_no,
             'exact_name'::text, 1.0::real
      from public.products p
      where p.name_normalized = q_norm
        and p.is_active = true
        and p.is_searchable = true
      limit lim;
    if found then
      return;
    end if;
  end if;

  -- 3) fuzzy / OCR
  -- Min-length applies only to the text half: short q_norm is ignored for fuzzy text
  -- but OCR tokens (each length >= 2) may still match.
  if q_norm is not null and char_length(q_norm) < 2 then
    q_norm := null;
  end if;

  if q_norm is null and not has_ocr then
    return;
  end if;

  return query
  with base as (
    select
      p.id,
      p.name,
      p.brand_name,
      p.manufacturer_name,
      p.barcode,
      p.report_no,
      greatest(
        case when q_norm is not null then similarity(p.name_normalized, q_norm) else 0 end,
        case when q_norm is not null
          then similarity(lower(coalesce(p.brand_name, '')), q_norm) else 0 end,
        case when q_norm is not null
          then similarity(lower(coalesce(p.manufacturer_name, '')), q_norm) else 0 end,
        case
          when q_norm is not null and p.search_tsv @@ plainto_tsquery('simple', q_norm)
          then 0.35 + ts_rank_cd(p.search_tsv, plainto_tsquery('simple', q_norm))
          else 0
        end,
        case
          when has_ocr then (
            select coalesce(max(word_similarity(lower(t), p.name_normalized)), 0)
            from unnest(ocr_tokens) as t
            where length(trim(t)) >= 2
          )
          else 0
        end
      )::real as score,
      case
        when has_ocr then 'ocr_fuzzy'
        else 'fuzzy'
      end as method
    from public.products p
    where p.is_active = true
      and p.is_searchable = true
      and (
        (q_norm is not null and (
          p.name_normalized % q_norm
          or lower(coalesce(p.brand_name, '')) % q_norm
          or lower(coalesce(p.manufacturer_name, '')) % q_norm
          or p.search_tsv @@ plainto_tsquery('simple', q_norm)
        ))
        or (
          has_ocr and exists (
            select 1 from unnest(ocr_tokens) t
            where length(trim(t)) >= 2
              and (
                word_similarity(lower(t), p.name_normalized) > 0.4
                -- position avoids LIKE metacharacter widening from OCR noise (% _)
                or position(lower(trim(t)) in p.name_normalized) > 0
              )
          )
        )
      )
  )
  select b.id, b.name, b.brand_name, b.manufacturer_name, b.barcode, b.report_no,
         b.method, b.score
  from base b
  where b.score >= min_score
  order by b.score desc
  limit lim;
end;
$$;

alter function public.match_products(text, text, text[], int, real) owner to definer_role;
revoke all on function public.match_products(text, text, text[], int, real)
  from public, anon, authenticated;
grant execute on function public.match_products(text, text, text[], int, real)
  to authenticated;
-- KD29: ff_anon_search hard OFF — no EXECUTE for anon

-- ---------------------------------------------------------------------------
-- get_product_detail — claims/ingredients + Trust tiers; no raw_payload
-- ---------------------------------------------------------------------------
create or replace function public.get_product_detail(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  perform public.assert_rpc_rate_limit('get_product_detail', 120);

  select jsonb_build_object(
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'brand_name', p.brand_name,
      'manufacturer_name', p.manufacturer_name,
      'barcode', p.barcode,
      'report_no', p.report_no,
      'daily_dose_text', p.daily_dose_text,
      'how_to_take_text', p.how_to_take_text,
      'timing_text', p.timing_text,
      'min_interval_hours', p.min_interval_hours,
      'form', p.form,
      'image_url', p.image_url,
      'data_completeness', p.data_completeness
    ),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'claim_text', c.claim_text,
        'claim_code', c.claim_code,
        'source_system', c.source_system
      ) order by c.created_at)
      from public.product_claims c where c.product_id = p.id
    ), '[]'::jsonb),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.name,
        'amount_text', pi.amount_text,
        'amount_value', pi.amount_value,
        'amount_unit', pi.amount_unit,
        'is_primary', pi.is_primary
      ) order by pi.is_primary desc, i.name)
      from public.product_ingredients pi
      join public.ingredients i on i.id = pi.ingredient_id
      where pi.product_id = p.id
    ), '[]'::jsonb),
    'active_issues_confirmed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'trust_tier', 'confirmed'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and (
          (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
          or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
          or (pil.link_method = 'manual')
        )
    ), '[]'::jsonb),
    'active_issues_possible', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'manufacturer_matched', pil.manufacturer_matched,
        'trust_tier', 'possible'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and pil.link_method = 'name_brand'
        and pil.confidence >= 0.80
        and pil.manufacturer_matched = true
    ), '[]'::jsonb)
  )
  into result
  from public.products p
  where p.id = p_id and p.is_active = true;

  return result;
end;
$$;

alter function public.get_product_detail(uuid) owner to definer_role;
revoke all on function public.get_product_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_product_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- get_my_stack_today — stack + today intake + trust badges
-- No rate limit MVP (low cardinality)
-- Body filters s.user_id = uid / il.user_id = uid; RLS also scopes definer to auth.uid().
-- ---------------------------------------------------------------------------
create or replace function public.get_my_stack_today(p_taken_on date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  tz text;
  day date;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  select coalesce(pr.timezone, 'Asia/Seoul') into tz
  from public.profiles pr where pr.user_id = uid;
  tz := coalesce(tz, 'Asia/Seoul');
  day := coalesce(p_taken_on, (timezone(tz, now()))::date);

  return coalesce((
    select jsonb_agg(row_json order by (row_json->>'created_at') desc)
    from (
      select jsonb_build_object(
        'stack_item_id', s.id,
        'product_id', s.product_id,
        'started_at', s.started_at,
        'schedule_times', s.schedule_times,
        'schedule_days', s.schedule_days,
        'dose_label', s.dose_label,
        'min_interval_hours', coalesce(s.min_interval_hours, p.min_interval_hours),
        'interval_guidance_text', coalesce(s.interval_guidance_text, p.timing_text),
        'suppress_alarms_within_interval', s.suppress_alarms_within_interval,
        'watch_enabled', s.watch_enabled,
        'notes', s.notes,
        'created_at', s.created_at,
        'product', jsonb_build_object(
          'name', p.name,
          'brand_name', p.brand_name,
          'manufacturer_name', p.manufacturer_name,
          'barcode', p.barcode,
          'report_no', p.report_no,
          'image_url', p.image_url,
          'daily_dose_text', p.daily_dose_text,
          'how_to_take_text', p.how_to_take_text,
          'timing_text', p.timing_text,
          'min_interval_hours', p.min_interval_hours
        ),
        'intake_today', (
          select jsonb_build_object(
            'status', il.status,
            'taken_at', il.taken_at,
            'source', il.source
          )
          from public.intake_logs il
          where il.stack_item_id = s.id
            and il.user_id = uid
            and il.taken_on = day
          order by il.taken_at desc
          limit 1
        ),
        'trust_issues_confirmed', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', iss.id,
            'issue_type', iss.issue_type,
            'title', iss.title,
            'source_url', iss.source_url,
            'link_method', pil.link_method,
            'confidence', pil.confidence,
            'trust_tier', 'confirmed'
          ))
          from public.product_issue_links pil
          join public.issues iss on iss.id = pil.issue_id
          where pil.product_id = s.product_id
            and iss.status = 'active'
            and (
              (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
              or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
              or (pil.link_method = 'manual')
            )
        ), '[]'::jsonb),
        'trust_issues_possible', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', iss.id,
            'issue_type', iss.issue_type,
            'title', iss.title,
            'source_url', iss.source_url,
            'link_method', pil.link_method,
            'confidence', pil.confidence,
            'manufacturer_matched', pil.manufacturer_matched,
            'trust_tier', 'possible'
          ))
          from public.product_issue_links pil
          join public.issues iss on iss.id = pil.issue_id
          where pil.product_id = s.product_id
            and iss.status = 'active'
            and pil.link_method = 'name_brand'
            and pil.confidence >= 0.80
            and pil.manufacturer_matched = true
        ), '[]'::jsonb)
      ) as row_json
      from public.user_stack_items s
      join public.products p on p.id = s.product_id
      where s.user_id = uid
        and s.is_active = true
        and p.is_active = true
    ) q
  ), '[]'::jsonb);
end;
$$;

alter function public.get_my_stack_today(date) owner to definer_role;
revoke all on function public.get_my_stack_today(date) from public, anon, authenticated;
grant execute on function public.get_my_stack_today(date) to authenticated;

-- ---------------------------------------------------------------------------
-- get_app_config — jsonb map of client-safe flags (KD28)
-- Invariant: only client-safe keys belong in app_config (service write).
-- Read path also allowlists ff_* + known tunables so a mistaken secret key is not shipped.
-- No rate limit MVP
-- ---------------------------------------------------------------------------
create or replace function public.get_app_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  into result
  from public.app_config
  where key like 'ff_%'
     or key in ('match_rerank_epsilon');
  return result;
end;
$$;

alter function public.get_app_config() owner to definer_role;
revoke all on function public.get_app_config() from public, anon, authenticated;
grant execute on function public.get_app_config() to authenticated;
