# RLS verification notes (PR2a catalog / issues)

Catalog tables are **deny-by-default** for `anon` / `authenticated`. Access is RPC-only (PR2c).

Defense in depth (both layers required):

1. **Privilege:** `REVOKE ALL` from `anon` / `authenticated` → primary client failure is **permission denied**
2. **RLS:** `ENABLE ROW LEVEL SECURITY` with **no** client policies → if SELECT is ever re-granted, result is **0 rows**

## Tables under deny-by-default

| Table | Client SELECT | Notes |
|-------|---------------|-------|
| `products` | denied | KD20 |
| `ingredients` | denied | |
| `product_ingredients` | denied | |
| `product_claims` | denied | |
| `product_source_links` | denied | raw_payload never client- or definer-visible |
| `issues` | denied | definer SELECT allowed except `raw_payload` / `raw_payload_expires_at` (column revoke) |
| `product_issue_links` | denied | |
| `ingest_runs` | denied | service / Edge only |
| `app_config` | denied | client via `get_app_config` RPC (PR2c) |

## Manual checks

### (1) Authenticated / anon — expect **permission denied** (no SELECT privilege)

As a JWT for `authenticated` or `anon` (SQL editor / PostgREST):

```sql
select * from public.products limit 1;
-- ERROR: permission denied for table products

select * from public.issues limit 1;
-- ERROR: permission denied for table issues

select * from public.app_config limit 1;
-- ERROR: permission denied for table app_config
```

**Do not treat “0 rows” as a pass here.** Empty result with success means someone granted SELECT and only RLS is protecting you — still wrong for KD20 privilege posture.

### (2) Optional RLS regression — temporary GRANT + still 0 rows

Only for verifying RLS layer independently (run as superuser / service, then clean up):

```sql
grant select on public.products to authenticated;
set role authenticated;
select * from public.products limit 1;  -- expect 0 rows (RLS, no policy)
reset role;
revoke select on public.products from authenticated;
```

### (3) service_role — rows visible

```sql
-- as service_role (BYPASSRLS): selects succeed when data exists
select count(*) from public.products;
select count(*) from public.issues;
select * from public.app_config;
```

### (4) definer_role — catalog scalars ok; issue raw columns denied

```sql
set role definer_role;
select id, title, status from public.issues limit 1;  -- ok if data exists
select raw_payload from public.issues limit 1;
-- ERROR: permission denied for column raw_payload (or table column privilege)
reset role;
```

## PR split note

- **PR2a:** schema + RLS deny-by-default + `definer_role` shell + catalog SELECT grants/policies
- **PR2c:** RPC functions, `OWNER TO definer_role`, user-table grants, rate buckets, executable pgTAP/CI asserts

## CI target (PR2c)

Assert `authenticated` has **no SELECT privilege** on `public.products` (not merely empty results). Smoke RPCs still return data under `definer_role`. Assert `definer_role` cannot select `issues.raw_payload`.
