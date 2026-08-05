# Structured search (API v2)

## Endpoint

```http
GET /api/v2/search
```

```text
https://world.openfoodfacts.org/api/v2/search?brands_tags=nutella&fields=code,product_name&page_size=20
```

**Rate limit: 10 req/min/IP** — do **not** use for typeahead.

## Common query params

| Param | Example | Notes |
|-------|---------|--------|
| `code` | `3263859883713,8437011606013` | Comma = multi barcode bulk |
| `brands_tags` | `nutella` | tag form |
| `categories_tags_en` | `Orange Juice` | |
| `nutrition_grades_tags` | `c` | Nutri-Score letter |
| `countries_tags_en` | `united-states` | |
| `labels_tags` | `en:organic` | |
| `fields` | `code,product_name,brands` | limit payload |
| `page` | `1` | 1-based |
| `page_size` | `20` | default ~24 |
| `sort_by` | `last_modified_t` | or product_name etc. |

## Multi-code bulk (barcode list)

```text
/api/v2/search?code=3263859883713,8437011606013,6111069000451&fields=code,product_name
```

Prefer this over N× product GETs when hydrating known codes (still respect search rate limit; for hundreds use bulk export).

## Response shape

```json
{
  "count": 1629,
  "page": 1,
  "page_count": 24,
  "page_size": 24,
  "products": [ { "code": "...", "product_name": "..." } ],
  "skip": 0
}
```

## v3 search

`/api/v3/search` — **not available** yet. Stay on v2 for structured search.

## Docs

- Cheatsheet search: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
- Tutorial search section: https://openfoodfacts.github.io/openfoodfacts-server/api/tutorial-off-api/
