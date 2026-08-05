---
name: nih-dsld-api
description: >
  US NIH Office of Dietary Supplements Dietary Supplement Label Database (DSLD) API v9.
  Label lookup by search, full label by id (ingredients, serving size, UPC, statements).
  Use for overseas/US supplement enrichment after MFDS miss; synergizes with Open Food Facts
  (barcode from OFF → DSLD label depth). Use when user runs /nih-dsld-api or mentions
  DSLD / NIH ODS / dietary supplement label database / 미국 영양제 라벨 API.
version: 1.0.0
tags: [nih, ods, dsld, dietary-supplement, usa, barcode, catalog, vita-guard]
---

# NIH DSLD API (nih-dsld-api)

## Overview

**DSLD** = [Dietary Supplement Label Database](https://dsld.od.nih.gov/)  
미국 **NIH Office of Dietary Supplements** 공식 건기식 **제품 라벨** 공개 DB.

| | |
|--|--|
| Base | `https://api.ods.od.nih.gov/dsld` |
| Version | v9 (현재 `GET /version` → e.g. 9.5.x) |
| Auth | **API 키 없음** (공개 읽기) |
| License | **CC0 1.0** (public domain dedication) — [api docs](https://api.ods.od.nih.gov/dsld/v9/) |
| Docs UI | https://api.ods.od.nih.gov/dsld/v9/ |
| Guide | https://dsld.od.nih.gov/api-guide |

Vita Guard: **국내 MFDS miss / OFF thin** 시 **미국 라벨 성분·용량·용법** 보강.

구조: `openfoodfacts-api` / `foodsafetykorea-api` 동일 (`SKILL.md` + `references/` + `assets/`).

| 엔드포인트 | 용도 | 레퍼런스 |
|------------|------|----------|
| **search-filter** | 키워드·필터 검색 (hits) | [search_filter.md](references/search_filter.md) |
| **label/{id}** | 라벨 전체 (UPC, ingredients, servings) | [get_label.md](references/get_label.md) |
| **browse-*** | 브랜드/제품 브라우즈 | [browse.md](references/browse.md) |
| 공통·환경·매핑 | | [api_endpoints.md](references/api_endpoints.md), [environment_config.md](references/environment_config.md), [vita_guard_mapping.md](references/vita_guard_mapping.md) |

## 환경

```bash
# 선택 (Edge / scripts / 리포 루트 .env)
DSLD_BASE_URL=https://api.ods.od.nih.gov/dsld
DSLD_USER_AGENT=VitaGuard/0.1 (dev@example.com)
# FF
FF_NIH_DSLD=true   # Edge: false 로 끄기
# 한도 상향 시 (선택) data.gov API key — **Edge/scripts only, never apps/mobile**
# DSLD_API_KEY=...
```

**기본 키 발급 불필요.** 익명 IP로 사용 가능.  
한도 상향이 필요하면 data.gov 키 (선택) — **서버 전용** (`apps/mobile` / `EXPO_PUBLIC_*` 금지).  
Vita Guard 제품 경로: Edge `catalog-resolve` 등에서만 외부 호출.

## 호출 규약

```text
GET {BASE}/version
GET {BASE}/v9/search-filter?q={query}&size=10&status=2
GET {BASE}/v9/label/{id}
```

```bash
curl -sS -A "VitaGuard/0.1 (dev@example.com)" \
  "https://api.ods.od.nih.gov/dsld/v9/search-filter?q=NOW%20Brewer%27s%20Yeast&size=5&status=2"

curl -sS -A "VitaGuard/0.1 (dev@example.com)" \
  "https://api.ods.od.nih.gov/dsld/v9/label/36433"
```

### UPC 주의 (중요)

- 라벨 필드 `upcSku` 예: `"7 33739 02410 7"` (공백 포함)
- digits-only `733739024107` 로 `q=` 검색하면 **hit 0** 인 경우 많음
- 스캔 매칭: `search-filter` 후보 → `label/{id}` → `normalize(upcSku) == scannedDigits`
- OFF 이름/브랜드로 검색한 뒤 UPC 확정이 실무 경로

## Cascade (OFF 시너지)

```text
1) MFDS C005 (국내)
2) Open Food Facts (바코드 exact — 빠름, 이미지)
3) NIH DSLD:
   - OFF hit 이름/브랜드로 search-filter
   - 또는 barcode digits search (보조)
   - getLabel → upcSku digits 일치 시 성분·용량·용법 merge
4) miss / thin + 교육 KB
```

| 소스 | 강점 | 약점 |
|------|------|------|
| OFF | 바코드 exact, 이미지, 글로벌 | 스텁 많음, 성분 빈약 |
| DSLD | **미국 공식 라벨**, 성분·serving·용법 | UPC 검색 약함, off-market 많음 |
| MFDS | 한국 기능성 | 해외 UPC 없음 |

**시너지:** OFF로 바코드/이름 → DSLD로 라벨 깊이.  
우선순위 권장: `mfds > barcode_map > nih_dsld ≥ open_food_facts > manual`  
(동일 바코드 thin OFF면 DSLD 필드로 overwrite 허용)

## 에이전트 절차

1. 이 SKILL + 필요한 references만 읽기
2. User-Agent 설정
3. 바코드만 있으면: search `q=digits` (실패 흔함) + 가능하면 제품명 search
4. 후보 top N `label/{id}` → `upcSku` digits 매칭
5. 매핑: [vita_guard_mapping.md](references/vita_guard_mapping.md) → `source_system: nih_dsld`
6. US structure/function 문구는 **식약처 기능성 아님** — `ingredient_edu` / 별 배지
7. rate: **1,000 req/h/IP** (키 없음) / **10,000/h** (data.gov 키).  
   sleep 100–200ms; label 후보 상한; bulk 금지. 초과 시 ~1h block.

## 클라이언트 템플릿

```text
.claude/skills/nih-dsld-api/assets/nih_dsld_api_client_template.py
```

```python
from nih_dsld_api_client_template import NihDsldClient

c = NihDsldClient()
label = c.find_by_barcode("733739024107", name_hint="Brewer's Yeast", brand_hint="NOW")
if label:
    print(label["fullName"], label.get("upcSku"), label.get("servingSizes"))
```

## Troubleshooting

| 증상 | 대응 |
|------|------|
| search count 0 for UPC digits | 정상 가능; 이름+브랜드 search 후 label upc 매칭 |
| 여러 Brewer's Yeast | `upcSku` digits exact; 없으면 on-market(status=1) 우선 |
| offMarket=1 | 표시는 가능, UI에 단종 가능 안내 |
| statements 많음 | Suggested/Recommended/Usage 만 dose로 사용 |

## Resources

- references/: endpoints, search, label, browse, mapping, env
- assets/: Python client
