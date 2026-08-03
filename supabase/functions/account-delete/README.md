# Edge Function: `account-delete`

**Endpoint:** `POST /functions/v1/account-delete`  
**Auth:** User JWT (`Authorization: Bearer <access_token>`)  
**Project:** `fxmxhcyfkokagplitdgi`

Full purge of the calling user's data, then Admin API delete of the auth user.  
Implements design G9 / Security & Privacy “Retention — after delete”.

## Behavior

1. Validate JWT → resolve `user.id` (body is ignored; no client-supplied user id).
2. **Service role** (server only) purges, in order:
   - suppress `issue_notifications` (`pending|sending|failed` → `suppressed`, reason `account_deleted`)
   - delete `intake_logs`
   - delete remaining `issue_notifications`
   - delete `user_stack_items`
   - delete `user_devices`
   - delete `pending_products` + Storage objects under `match-photos/{user_id}/`
   - delete `profiles`
   - `auth.admin.deleteUser(userId)`
3. Response: `{ "ok": true, "purged": ["…"], "warnings"?: ["…"] }` or error JSON.

### Storage purge policy (`match-photos`)

| Condition | Behavior |
|-----------|----------|
| Bucket not found (pre-PR10a) | Non-fatal: step `storage_match_photos_skipped`, `warnings: ["storage_bucket_missing"]` |
| Folder list | **Paginated** (`limit` 100 + `offset`) until empty; hard fail if list cap exceeded |
| List error (not missing bucket) + no known `photo_path` | **500** `storage_list: …` (fail closed) |
| List error + known paths only | Attempts remove of known paths; then **500** `storage_list_incomplete` (no silent residual claim) |
| `remove` error when objects targeted | **500** `storage_remove: …` — never reports `storage_match_photos` as purged |
| Empty folder / no paths | Step `storage_match_photos`, `removed: 0` |

**No residual intake/stack** after successful delete (design invariant).

## Environment secrets

Supabase Edge **auto-injects** these for deployed functions. Do **not** put them in the mobile app, git, or EAS public env.

| Variable | Role | Where set |
|----------|------|-----------|
| `SUPABASE_URL` | Project API URL | Auto (Edge runtime) |
| `SUPABASE_ANON_KEY` | Validate user JWT via `auth.getUser` | Auto |
| `SUPABASE_SERVICE_ROLE_KEY` | RLS bypass + Admin deleteUser | Auto (privileged) |

### Local (`supabase functions serve`)

```bash
# From repo root — secrets from linked project or .env.local (gitignored)
supabase secrets list   # hosted
# or export for local serve:
export SUPABASE_SERVICE_ROLE_KEY=...   # Dashboard → Settings → API → service_role
supabase functions serve account-delete --env-file supabase/.env.local
```

**Never** add `SUPABASE_SERVICE_ROLE_KEY` / `service_role` to `apps/mobile` (CI greps for this).

### Hosted deploy

```bash
supabase functions deploy account-delete --project-ref fxmxhcyfkokagplitdgi
```

JWT verification: default `verify_jwt = true` (API gateway). Function still re-validates with `getUser()`.

## Client call (mobile)

```ts
const session = (await supabase.auth.getSession()).data.session;
await fetch(`${SUPABASE_URL}/functions/v1/account-delete`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${session.access_token}`,
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  },
});
// then local signOut + clear session
```

## Failure modes

| HTTP | `error` | Meaning |
|------|---------|---------|
| 401 | `missing_authorization` / `invalid_token` | No/bad JWT |
| 405 | `method_not_allowed` | Not POST |
| 500 | `server_misconfigured` | Missing env |
| 500 | `purge_failed` | Partial purge; `steps_done` lists completed steps — investigate logs before retry. Includes storage list/remove failures when residual objects may remain. |

Partial failure: auth user may still exist. Ops should re-run with service role or finish residual rows manually. Prefer idempotent re-invoke while session still valid.

## Related docs

- `docs/legal/kr-compliance-checklist.md` — retention & 국외 이전
- `docs/legal/consent-matrix.md` — Settings → account delete surface
- `docs/legal/privacy.md` — 계정·데이터 삭제 고지
