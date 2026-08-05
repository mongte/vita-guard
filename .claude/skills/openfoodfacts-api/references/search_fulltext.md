# Full-text / keyword search

## Status

| API | Full-text |
|-----|-----------|
| v2 server API | **No** |
| v3 server API | **No** |
| Legacy `/cgi/search.pl` | Yes (not recommended for new apps) |
| **Search-a-licious** | Future / dedicated API |

## Search-a-licious (preferred for text)

- Site: https://search.openfoodfacts.org/
- Docs: https://search.openfoodfacts.org/docs

Use when users type free text (product names). For Vita Guard **barcode cascade**, full-text is secondary (use in-app search RPC first).

## Legacy: cgi/search.pl

```text
GET /cgi/search.pl?search_terms=coq10&search_simple=1&action=process&json=1
```

```text
https://world.openfoodfacts.org/cgi/search.pl?search_terms=omega+3&json=1&page_size=20
```

Notes:

- Heavier on OFF infra — rate-limit carefully  
- Prefer structured `/api/v2/search` tags when possible  
- Not for new production typeahead

## Agent guidance

1. Barcode scan → **product_by_barcode** only  
2. Name search in Vita Guard → local/DB `match_products` first  
3. OFF full-text only if explicitly needed for overseas enrichment  
