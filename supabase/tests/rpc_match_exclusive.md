# RPC match exclusive branches + Trust + grants (PR2c)

Normative behavior from wiki [[RPC-API]] · [[카탈로그-매칭]] (exclusive match pipeline).

| RPC | Owner | EXECUTE | Rate limit |
|-----|-------|---------|------------|
| `match_products` | `definer_role` | `authenticated` only | 60 / user / **calendar hour** |
| `get_product_detail` | `definer_role` | `authenticated` only | 120 / user / **calendar hour** |
| `get_my_stack_today` | `definer_role` | `authenticated` only | none (MVP) |
| `get_app_config` | `definer_role` | `authenticated` only | none (MVP); allowlist `ff_%` + `match_rerank_epsilon` |
| `assert_rpc_rate_limit` | `definer_role` | none (internal) | calendar-hour buckets |
| `normalize_barcode` | migration role | `definer_role` only | internal helper |

Rate limit = `date_trunc('hour', now())` calendar-hour bucket (**not** a sliding window).

`anon` has **no** EXECUTE (KD29 `ff_anon_search` hard OFF). Clients never `SELECT` catalog tables (KD20).

---

## Setup fixtures (service_role)

```sql
-- Two products: same name different manufacturers; one with barcode
insert into public.products (id, name, brand_name, manufacturer_name, barcode, report_no, is_active, is_searchable)
values
  (
    '11111111-1111-1111-1111-111111111111',
    '비타민C 1000',
    '헬시브랜드',
    '제조사에이',
    '8801234567890',
    '20040012345',
    true, true
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    '비타민C 1000',
    '헬시브랜드',
    '제조사비',
    null,
    '20040099999',
    true, true
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    '오메가3 프리미엄',
    '오메가코',
    '마린팜',
    '8809876543210',
    null,
    true, true
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    'Hidden Inactive',
    null, null, '8800000000001', null,
    false, true  -- inactive: never returned
  )
on conflict (id) do nothing;

-- Claim + ingredient for detail smoke
insert into public.ingredients (id, name)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '비타민C')
on conflict do nothing;

insert into public.product_ingredients (product_id, ingredient_id, amount_text, is_primary)
values (
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '1000mg',
  true
) on conflict do nothing;

insert into public.product_claims (product_id, claim_text, source_system)
values (
  '11111111-1111-1111-1111-111111111111',
  '항산화에 도움을 줄 수 있음',
  'mfds_catalog'
);

-- Trust fixtures
insert into public.issues (id, issue_type, status, title, source_system, external_key)
values
  (
    'iss00001-0001-0001-0001-000000000001',
    'recall', 'active', 'Confirmed recall fixture',
    'mfds_issues', 'ext-conf-1'
  ),
  (
    'iss00002-0002-0002-0002-000000000002',
    'non_compliance', 'active', 'Possible name_brand fixture',
    'mfds_issues', 'ext-pos-1'
  ),
  (
    'iss00003-0003-0003-0003-000000000003',
    'recall', 'active', 'Possible without manufacturer_matched (must NOT surface)',
    'mfds_issues', 'ext-pos-hidden'
  )
on conflict do nothing;

insert into public.product_issue_links (product_id, issue_id, link_method, confidence, manufacturer_matched)
values
  (
    '11111111-1111-1111-1111-111111111111',
    'iss00001-0001-0001-0001-000000000001',
    'exact_report_no', 0.98, true
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    'iss00002-0002-0002-0002-000000000002',
    'name_brand', 0.85, true
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    'iss00003-0003-0003-0003-000000000003',
    'name_brand', 0.90, false  -- must not appear in Possible
  )
on conflict do nothing;
```

Authenticate as a real user (or set JWT claims) before calling RPCs.

---

## (1) Exclusive barcode — miss does **not** fall through to fuzzy

```sql
-- miss: barcode not in catalog
select * from public.match_products(
  query_text => '비타민C',          -- would fuzzy-match if fall-through
  query_barcode => '9999999999999'
);
-- expect: 0 rows (exclusive RETURN after barcode branch)

-- hit
select product_id, match_method, score
from public.match_products(query_barcode => '880-1234-567890');  -- normalize strips non-digits
-- expect: 1 row, match_method = 'barcode', score = 1.0,
--         product_id = 11111111-1111-1111-1111-111111111111
```

## (2) Exclusive exact_name — multi-manufacturer, no fuzzy mix-in

```sql
select product_id, manufacturer_name, match_method, score
from public.match_products(query_text => '비타민C 1000')
order by manufacturer_name;
-- expect: 2 rows, both match_method = 'exact_name', score = 1.0
--         manufacturers 제조사에이 + 제조사비
--         no 'fuzzy' rows mixed in
```

## (3) Case-insensitive fuzzy (name_normalized is lowercased)

```sql
-- No exact_name hit; fuzzy must use lower / name_normalized
select product_id, match_method, score
from public.match_products(query_text => '오메가3')
order by score desc;
-- expect: ≥1 row for 오메가3 프리미엄, match_method = 'fuzzy', score ≥ min_score

-- Upper/mixed case query must still match (q_norm = lower(trim(...)))
select product_id, match_method
from public.match_products(query_text => '  OMEGA  ')  -- may be low score; prefer KR fixture
limit 5;

-- Explicit case on stored brand path: query lower, brand mixed — similarity uses lower(brand)
select product_id, match_method
from public.match_products(query_text => '오메가코');
-- expect: product 3333… via brand fuzzy (or name if overlapping)
```

## (4) Short query guard (text only; OCR still allowed)

```sql
select * from public.match_products(query_text => '비');
-- expect: 0 rows (short text ignored; no OCR tokens)

-- short text + useful OCR tokens must still fuzzy on OCR path
select product_id, match_method
from public.match_products(
  query_text => '비',
  ocr_tokens => array['오메가3', '프리미엄']
);
-- expect: ≥0 rows from OCR (not forced empty by short query_text)
```

## (5) get_product_detail — claims/ingredients, Trust tiers, no raw

```sql
select public.get_product_detail('11111111-1111-1111-1111-111111111111');
-- expect jsonb keys: product, claims, ingredients,
--   active_issues_confirmed, active_issues_possible
-- claims non-empty; ingredients non-empty
-- confirmed includes exact_report_no issue
-- possible includes manufacturer_matched=true name_brand only
-- possible does NOT include iss00003 (manufacturer_matched=false)
-- top-level must NOT contain raw_payload / product_source_links

-- inactive product
select public.get_product_detail('44444444-4444-4444-4444-444444444444');
-- expect: null
```

## (6) get_my_stack_today + get_app_config smoke

```sql
-- after user has an active stack item on product 1111…
select public.get_my_stack_today(null);
-- expect: array with product scalars, intake_today, trust_issues_confirmed/possible

select public.get_app_config();
-- expect: object including ff_anon_search = false, ff_llm_match_assist = false, …
```

## (7) Rate limit

```sql
-- After >60 match_products calls in the same hour bucket for the same user:
-- ERROR: rate_limit_exceeded (SQLSTATE P0001)

-- After >120 get_product_detail calls:
-- ERROR: rate_limit_exceeded (SQLSTATE P0001)
```

## (8) Privilege posture

```sql
-- as authenticated JWT
select * from public.products limit 1;
-- ERROR: permission denied for table products

select has_function_privilege('anon', 'public.match_products(text,text,text[],int,real)', 'EXECUTE');
-- expect: false

select has_function_privilege('authenticated', 'public.match_products(text,text,text[],int,real)', 'EXECUTE');
-- expect: true

select r.rolname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public'
  and p.proname in (
    'match_products', 'get_product_detail',
    'get_my_stack_today', 'get_app_config', 'assert_rpc_rate_limit'
  );
-- expect: all definer_role
```

## CI hooks

- `scripts/ci/assert_rpc_grants.sql` — owner + privilege asserts (no live data required)
- Manual / future pgTAP: exclusive barcode miss, exact_name multi, case-insensitive fuzzy
