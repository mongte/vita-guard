-- ============================================================================
-- PR10a follow-up (O1): bind pending_products.photo_path to owner folder
-- ============================================================================
-- Storage RLS already blocks foreign object I/O, but an unconstrained photo_path
-- on insert could poison future service_role delete-by-photo_path (promote /
-- reject / TTL). Authenticated inserts must use:
--   photo_path IS NULL
--   OR photo_path = '{auth.uid()}/{pending_id}.{ext}'  (single path segment)
-- Service role / postgres / supabase_admin remain exempt (promote + purge).
-- ============================================================================

create or replace function public.pending_products_client_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text;
  owner_prefix text;
  rest text;
  stem text;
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

    -- photo_path: null OR `{auth.uid()}/{pending_id}.{ext}` (no nested folders)
    if new.photo_path is not null then
      if auth.uid() is null then
        raise exception 'pending_products: photo_path requires authenticated user'
          using errcode = '42501';
      end if;
      owner_prefix := auth.uid()::text || '/';
      if new.photo_path not like owner_prefix || '%' then
        raise exception
          'pending_products: photo_path must start with auth.uid() folder prefix'
          using errcode = '42501';
      end if;
      rest := substr(new.photo_path, length(owner_prefix) + 1);
      if rest is null or rest = '' or position('/' in rest) > 0 then
        raise exception
          'pending_products: photo_path must be a single object under owner folder'
          using errcode = '42501';
      end if;
      -- Filename stem must equal pending id (binds column to row for delete-after-match)
      stem := regexp_replace(rest, '\.[^.]+$', '');
      if stem is distinct from new.id::text then
        raise exception
          'pending_products: photo_path filename stem must equal pending id'
          using errcode = '42501';
      end if;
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

comment on function public.pending_products_client_guard() is
  'Client: insert open only; photo_path null or {auth.uid()}/{id}.ext; update open→cancelled only. service_role exempt.';
