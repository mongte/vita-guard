---
name: openfoodfacts-api
description: >
  Open Food Facts (OFF) open data API로 해외·글로벌 식품/보충제 바코드 조회, 제품 상세,
  구조화 검색, 택소노미, bulk export, 이미지, write 기여를 할 때 사용.
  catalog-resolve cascade (C005 miss → OFF), NormalizedProduct 매핑, ODbL attribution,
  rate limit, User-Agent 필수. Use when user runs /openfoodfacts-api or mentions
  Open Food Facts / OFF API / openfoodfacts barcode / 해외 바코드.
version: 1.0.0
tags: [openfoodfacts, off, open-data, barcode, catalog, overseas, vita-guard]
---

# Open Food Facts API (openfoodfacts-api)

## Overview

Open Food Facts = 크라우드 소싱 식품 DB. **읽기는 API 키 없음** (User-Agent 필수).  
Vita Guard에서 **국내 MFDS(C005) miss 후 해외 UPC 보강**에 사용.

구조: `foodsafetykorea-api` 와 동일 (`SKILL.md` + `references/` + `assets/`).

| 영역 | 용도 | 레퍼런스 |
|------|------|----------|
| **Product by barcode** | 스캔 exact (v2/v3) | [product_by_barcode.md](references/product_by_barcode.md) |
| **Search structured** | 필터 검색 v2 | [search_structured.md](references/search_structured.md) |
| **Search full-text** | 키워드 (legacy + Search-a-licious) | [search_fulltext.md](references/search_fulltext.md) |
| **Write / contribute** | 제품 추가·편집 (auth) | [write_product.md](references/write_product.md) |
| **Images** | 업로드·선택 | [images.md](references/images.md) |
| **Taxonomy / suggest** | 카테고리·브랜드 제안 | [taxonomy.md](references/taxonomy.md) |
| **Bulk export** | 대량 덤프 (CSV/JSONL) | [bulk_export.md](references/bulk_export.md) |
| **Cheatsheet** | 필드 패턴 빠른 참조 | [cheatsheet.md](references/cheatsheet.md) |

공통 엔드포인트: [api_endpoints.md](references/api_endpoints.md)  
환경·라이선스: [environment_config.md](references/environment_config.md)  
Vita Guard 매핑: [vita_guard_mapping.md](references/vita_guard_mapping.md)

## 환경

```bash
# 권장 (Edge / scripts / 리포 루트 .env — 시크릿 아님)
OPENFOODFACTS_USER_AGENT=VitaGuard/0.1 (dev@example.com)
OPENFOODFACTS_BASE_URL=https://world.openfoodfacts.org   # prod
# 스테이징: https://world.openfoodfacts.net  (+ Basic off:off)

# 선택 (쓰기/기여 시만 — **server/scripts only**, never apps/mobile)
# OPENFOODFACTS_USER_ID=your_username   # 이메일이 아님
# OPENFOODFACTS_PASSWORD=...
```

읽기 전용 조회는 **API 키 없이** 가능. User-Agent 미설정 시 봇으로 차단 위험.  
쓰기 자격증명·세션은 **Edge/scripts 전용** (클라이언트 번들 금지).  
식약처 `FOODSAFETYKOREA_KEY` 와 무관 — 그 키도 모바일에 두지 말 것.

## 호출 규약 (읽기)

```text
# 바코드 → 제품 (스캔 cascade에 핵심)
GET {BASE}/api/v2/product/{barcode}.json
GET {BASE}/api/v2/product/{barcode}.json?fields=product_name,brands,quantity,ingredients_text,image_url,countries
GET {BASE}/api/v3/product/{barcode}          # v3 권장 (신규)

# 구조화 검색
GET {BASE}/api/v2/search?code=3263859883713,8437011606013&fields=code,product_name
GET {BASE}/api/v2/search?brands_tags=nutella&page_size=20

# User-Agent 필수
User-Agent: VitaGuard/0.1 (contact@example.com)
```

```bash
curl -sS -A "VitaGuard/0.1 (dev@example.com)" \
  "https://world.openfoodfacts.org/api/v2/product/898440001165.json?fields=product_name,brands,quantity,countries"
```

## Rate limits (준수 필수)

| 종류 | 한도 |
|------|------|
| Product GET | **15 req/min/IP** (유저별이면 유저당) |
| Search | **10 req/min/IP** — search-as-you-type 금지 |
| Write | 별도 한도 느슨 / 스팸 방지 auth |
| 수백 건 이상 | API 연속 호출 말고 **[bulk export](references/bulk_export.md)** |

초과 시 IP 밴 가능 → reuse@openfoodfacts.org

## 라이선스 (쓰기 전 필수 숙지)

| 대상 | 라이선스 | 조건 |
|------|----------|------|
| DB | [ODbL](https://opendatacommons.org/licenses/odbl/1.0/) | attribution + **share-alike** |
| 개별 컨텐츠 | [DbCL](https://opendatacommons.org/licenses/dbcl/1.0/) | 약관 준수 |
| 이미지 | CC BY-SA 3.0 | attribution + share-alike |

약관: https://world.openfoodfacts.org/terms-of-use  
UI에 출처 표시 예: `Open Food Facts (https://world.openfoodfacts.org) — ODbL`

API 사용 고지 폼: https://docs.google.com/forms/d/e/1FAIpQLSdIE3D8qvjC_zRJw1W8OmuHhsWJ_NSckiiniAHlfaVwUZCziQ/viewform

## 에이전트 절차

1. 이 `SKILL.md` + **해당 references 파일만** 읽기 (전체 문서 덤프 금지)
2. User-Agent 설정; 스테이징이면 Basic `off:off`
3. **스캔 경로:** barcode → `GET /api/v2/product/{code}` → `status==1` 이면 hit
4. Vita Guard 정규화: [vita_guard_mapping.md](references/vita_guard_mapping.md) → `source_system: open_food_facts`
5. C005 miss 시 catalog-resolve cascade 보조 소스로 연결 (design-catalog-resolve-cascade)
6. 대량 수집은 bulk export; API 폴링 금지
7. 비밀번호·세션 쿠키 **로그/커밋 금지**

## 클라이언트 템플릿

```text
.claude/skills/openfoodfacts-api/assets/openfoodfacts_api_client_template.py
```

```python
from openfoodfacts_api_client_template import OpenFoodFactsClient

client = OpenFoodFactsClient()  # User-Agent 자동
p = client.get_product("898440001165", fields=["product_name", "brands", "quantity"])
if p:
    print(p["product_name"], p.get("brands"))
```

## Vita Guard 매핑 요약

| OFF | source_system | 대상 |
|-----|----------------|------|
| product by barcode | `open_food_facts` | products (+ barcode exact) |
| ingredients_text | (text) | ingredients 파싱 후보 (신뢰 낮음) |
| image_url | — | products.image_url (CC BY-SA 표기) |
| nutriments | — | 참고만; 건기식 공식 아님 |

`mfds_catalog` / `barcode_map` 보다 **우선순위 낮음** (SOURCE_PRIORITY 확장 시 manual 근처).

## Troubleshooting

| 증상 | 대응 |
|------|------|
| status 0 / product not found | 바코드 미등록; 0 패딩 변형 시도 (`0`+code) |
| 401/403 on write | user_id/password 또는 세션; 이메일을 user_id로 쓰지 말 것 |
| 429 / ban | rate limit; bulk export로 전환 |
| 503 | 글로벌 한도; 재시도·로컬 인스턴스 |
| 스테이징 실패 | Basic auth `off:off` |
| 빈 product_name | `product_name_en` / `generic_name` fallback |

## Resources

### references/
엔드포인트별 스펙·필드·Vita 매핑.

### assets/
`openfoodfacts_api_client_template.py` — User-Agent, get_product, search, rate-limit sleep.
