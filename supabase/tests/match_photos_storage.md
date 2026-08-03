# match-photos storage policies (PR10a)

Manual / SQL asserts for private bucket `match-photos`. Path contract: `{user_id}/{pending_id}.jpg`.

## Setup

- Two authenticated JWTs: `user_a`, `user_b` (`uid_a`, `uid_b`)
- Bucket `match-photos` exists (`public = false`)
- No service role in client tests

## (1) Own-folder insert / select

As **user_a**:

```sql
-- Via Storage API (PostgREST storage) equivalent path:
-- PUT /storage/v1/object/match-photos/{uid_a}/{pending_id}.jpg
-- OK when first folder segment = auth.uid()
```

```sql
select name from storage.objects
where bucket_id = 'match-photos'
  and (storage.foldername(name))[1] = '<uid_a>';
-- own objects only under RLS
```

## (2) Cross-user isolation

As **user_b**:

```sql
select * from storage.objects
where bucket_id = 'match-photos'
  and name = '<uid_a>/<pending_id>.jpg';
-- 0 rows (policy using foldername ≠ auth.uid())
```

Insert to foreign folder:

```text
PUT match-photos/{uid_a}/x.jpg as user_b
→ FAIL (WITH CHECK foldername[1] = auth.uid())
```

## (3) Nested path rejected

```text
PUT match-photos/{uid_a}/nested/x.jpg
→ FAIL (array_length(foldername) must be 1)
```

## (4) Delete own on cancel

As **user_a** after cancel pending:

```text
DELETE match-photos/{uid_a}/{pending_id}.jpg → OK
DELETE match-photos/{uid_b}/... → 0 / FAIL
```

## (5) Delete-after-match notes (ops — not client)

| Event | Actor | Action |
|-------|-------|--------|
| Promote / reject / duplicate | **service_role** worker | Delete object at `photo_path`; clear path |
| Open > 7 days | Cron / Edge (future) | Purge object + null `photo_path` |
| Client cancel | authenticated | Best-effort DELETE own object |
| Account delete (PR10b) | service_role | Purge `{user_id}/` prefix |

Clients **never** promote pending or hold service role. Photo is optional; submit works without storage.

## Expected outcomes

| Scenario | Pass |
|----------|------|
| Insert under own uid folder | OK |
| Select foreign folder | 0 rows |
| Insert under foreign folder | denied |
| Deep nested path | denied |
| Delete own | OK |
| Anon access | denied (no policy) |
