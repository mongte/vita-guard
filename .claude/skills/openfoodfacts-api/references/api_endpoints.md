# API endpoints overview

## Bases

| Env | Base URL | Auth |
|-----|----------|------|
| **Production** | `https://world.openfoodfacts.org` | Read: User-Agent only |
| **Staging** | `https://world.openfoodfacts.net` | HTTP Basic `off:off` + User-Agent |

지역 미러 예: `https://kr.openfoodfacts.org` (사이트; API는 world 호스트 권장).

## Versions

| Version | Status | Notes |
|---------|--------|--------|
| **v3** (latest v3.6) | Current — 신규 권장 | tags_sources 등 |
| **v2** | Deprecated but widely used | 스캔·검색 예제 풍부 |
| v1 / cgi | Legacy | search.pl 등 |

Vita Guard MVP: **v2 product + search** 로 충분. 신규 write/image는 v3 검토.

## Endpoint map

| Method | Path | Auth | Rate | 레퍼런스 |
|--------|------|------|------|----------|
| GET | `/api/v2/product/{barcode}.json` | UA | 15/min product | product_by_barcode |
| GET | `/api/v3/product/{barcode}` | UA | 15/min product | product_by_barcode |
| GET | `/api/v2/search` | UA | **10/min search** | search_structured |
| GET | `/cgi/search.pl` | UA | search | search_fulltext (legacy) |
| GET | search.openfoodfacts.org | UA | (Search-a-licious) | search_fulltext |
| POST | `/cgi/product_jqm2.pl` | user+pass / session | write | write_product |
| POST | `/cgi/product_image_upload.pl` | user+pass | write | images |
| GET | `/cgi/suggest.pl` | UA | — | taxonomy |
| GET | `/api/v2/taxonomy` | UA | — | taxonomy |
| GET | `/api/v3/taxonomy_suggestions` | UA | — | taxonomy |
| GET | `/api/v3/attribute_groups` | UA | — | cheatsheet |
| — | CSV / JSONL dump | UA | bulk | bulk_export |

## Official docs

- Intro: https://openfoodfacts.github.io/openfoodfacts-server/api/
- Cheatsheet: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
- OpenAPI v2: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v2/
- OpenAPI v3: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v3/
- Data page: https://world.openfoodfacts.org/data
- Terms: https://world.openfoodfacts.org/terms-of-use

## Headers (모든 요청)

```http
User-Agent: VitaGuard/0.1 (your-email@example.com)
Accept: application/json
```

Staging:

```http
Authorization: Basic b2ZmOm9mZg==
```

(`off:off` base64)
