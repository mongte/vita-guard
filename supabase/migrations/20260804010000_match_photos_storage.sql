-- ============================================================================
-- PR10a — match-photos storage bucket + owner-only policies
-- ============================================================================
-- Design (KD11):
--   - Bucket `match-photos`: private
--   - Path: `{user_id}/{pending_id}.jpg`
--   - Optional photo on unmatched submit (pending_products.photo_path)
--
-- Delete-after-match (ops contract — not client-callable promote):
--   1. On service-role promote / reject / duplicate of a pending row: delete
--      storage object at photo_path (and clear photo_path). Prefer Edge/worker
--      that already holds service role — never expose service role to the app.
--   2. TTL for still-open rows: purge objects (and null photo_path) when
--      pending is open > 7 days (pg_cron + storage admin or Edge). Documented
--      for PR10c observability / future retention job — not shipped here.
--   3. Client cancel (open → cancelled): best-effort delete own object via
--      storage RLS (authenticated DELETE on own folder).
--   4. Account-delete (PR10b): purge entire `{user_id}/` prefix.
-- ============================================================================

-- Private bucket (idempotent)
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'match-photos',
  'match-photos',
  false,
  5242880, -- 5 MiB
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- storage.objects policies — first path segment must equal auth.uid()
-- foldername('uid/pending.jpg') → {uid, pending.jpg}; [1] = uid
-- ---------------------------------------------------------------------------

drop policy if exists match_photos_select_own on storage.objects;
create policy match_photos_select_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'match-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists match_photos_insert_own on storage.objects;
create policy match_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'match-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    -- Enforce `{user_id}/{pending_id}.ext` (single nested object, no deeper trees)
    and array_length(storage.foldername(name), 1) = 1
  );

drop policy if exists match_photos_update_own on storage.objects;
create policy match_photos_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'match-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'match-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 1
  );

drop policy if exists match_photos_delete_own on storage.objects;
create policy match_photos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'match-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- service_role bypasses RLS (promote + account-delete + TTL purge).
-- No anon policies: private bucket, authenticated only.
