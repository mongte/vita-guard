---
name: foodsafetykorea-api
description: >
  식품안전나라(식약처) OpenAPI로 건강기능식품 카탈로그·바코드·회수/판매중지·영양DB를
  조회·시드·검증할 때 사용. FOODSAFETYKOREA_KEY, C003/C005/I0490/I2570/I0760, 건기식 품목,
  바코드 연계, Trust 이슈, 원료 정규화, mfds_catalog adapter 작업 시 로드.
  Use when user runs /foodsafetykorea-api or mentions 식품안전나라 API / MFDS openapi.
version: 1.0.0
tags: [foodsafetykorea, mfds, openapi, catalog, barcode, korea, vita-guard]
---

# 식품안전나라 OpenAPI (foodsafetykorea-api)

## Overview

식품안전나라 데이터활용서비스 OpenAPI 가이드 (kiwoom-api 스킬 구조와 동일: `SKILL.md` + `references/` + `assets/`).  
**한 키 `FOODSAFETYKOREA_KEY`로 서비스ID만 바꿔 호출.**

| 코드 | 용도 | 레퍼런스 |
|------|------|----------|
| **C003** | 품목제조신고(원재료) — 카탈로그 | [references/c003_catalog.md](references/c003_catalog.md) |
| **C005** | 바코드연계제품정보 | [references/c005_barcode.md](references/c005_barcode.md) |
| **I0490** | 회수·판매중지 — Trust | [references/i0490_recall.md](references/i0490_recall.md) |
| **I2570** | 유통바코드 (보조) | [references/i2570_distribution_barcode.md](references/i2570_distribution_barcode.md) |
| **I0760** | 건강기능식품 영양DB — 원료 분류 | [references/i0760_nutrition_db.md](references/i0760_nutrition_db.md) |

공통: [references/api_endpoints.md](references/api_endpoints.md)  
환경: [references/environment_config.md](references/environment_config.md)

## 환경 설정

```bash
# mobile/.env (이 프로젝트 기본)
FOODSAFETYKOREA_KEY=발급받은인증키
```

발급·활용신청: https://www.foodsafetykorea.go.kr/apiMain.do  
신청 대상: **C003, C005, I0490, I2570, I0760**

## 호출 규약

```text
http://openapi.foodsafetykorea.go.kr/api/{KEY}/{SERVICE_ID}/{json|xml}/{START}/{END}
http://openapi.foodsafetykorea.go.kr/api/{KEY}/{SERVICE_ID}/json/{START}/{END}/{PARAM}={VALUE}
```

- `START`/`END`: 1-based, **한 요청 ≤ 1000건**
- 요청 간격 0.5–1s 권장

```bash
# mobile/.env 로드 후 (키 값은 출력하지 말 것)
set -a && source mobile/.env && set +a
curl -sS "http://openapi.foodsafetykorea.go.kr/api/${FOODSAFETYKOREA_KEY}/C003/json/1/5"
```

## 에이전트 절차

1. `FOODSAFETYKOREA_KEY` 로드 (`mobile/.env` 우선) — **값 로그 금지**
2. 대상 서비스 레퍼런스 **해당 파일만** 읽기
3. 페이지네이션으로 수집; rate limit 준수
4. Vita Guard 스키마 정규화 (`NormalizedProduct` / issues) — design Phase0 규칙
5. raw PII strip; raw_payload RPC 미노출

## 클라이언트 템플릿

```text
.claude/skills/foodsafetykorea-api/assets/foodsafetykorea_api_client_template.py
```

```python
from foodsafetykorea_api_client_template import FoodSafetyKoreaClient

client = FoodSafetyKoreaClient()  # mobile/.env 자동 탐색
page = client.fetch("C003", start=1, end=5)
print("total", page["total_count"])

for rows in client.iter_all("I0760", page_size=500, max_pages=2):
    print(len(rows))
```

## Vita Guard 매핑

| 소스 | source_system | 대상 |
|------|----------------|------|
| C003 | `mfds_catalog` | products, claims, ingredients |
| C005 / I2570 | `barcode_map` | products.barcode |
| I0490 | `mfds_issues` | issues + links |
| I0760 | (nutrition taxonomy) | ingredients 정규화 |

## Troubleshooting

| 증상 | 대응 |
|------|------|
| INFO-100 | 키 무효 / 미신청 |
| ERROR-500 | 서버·샘플키; 본인 키 재시도 |
| 바코드 빈약 | C003+C005 조인; I2570은 2018 이후 stale 가능 |
| 원료 파싱 난항 | I0760 소분류와 매칭 |

## Resources

### references/
개별 서비스 스펙 파일 (필드·매핑·주의사항).

### assets/
`foodsafetykorea_api_client_template.py` — 키 로드, fetch, 페이지 이터레이션.
