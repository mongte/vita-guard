# RLS verification notes (PR2a catalog / issues)

Catalog tables are **deny-by-default** for `anon` / `authenticated`. Access is RPC-only (PR2c).

## Tables under deny-by-default

| Table | Client SELECT | Notes |
|-------|---------------|-------|
| `products` | denied | KD20 |
| `ingredients` | denied | |
| `product_ingredients` | denied | |
| `product_claims` | denied | |
| `product_source_links` | denied | raw_payload never client-visible |
| `issues` | denied | |
| `product_issue_links` | denied | |
| `ingest_runs` | denied | service / Edge only |
| `app_config` | denied | client via `get_app_config` RPC (PR2c) |

## Manual checks (SQL editor as authenticated JWT)

```sql
-- Expect: empty / permission denied / 0 rows (RLS)
select * from public.products limit 1;
select * from public.issues limit 1;
select * from public.app_config limit 1;
```

As `service_role`, the same selects succeed (bypass RLS).

## CI target (PR2c)

Assert `authenticated` has no `SELECT` privilege on `public.products` and smoke RPCs still return data under `definer_role`.
