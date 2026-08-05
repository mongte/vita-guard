# I0760 — 건강기능식품 영양DB

## 메타

| 항목 | 값 |
|------|-----|
| 서비스ID | **I0760** |
| 이름 | 건강기능식품 영양DB |
| 상세 | https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=I0760 |
| data.go.kr | https://www.data.go.kr/data/15085712/openapi.do |
| 용도 | **원료 표준 분류** (ingredients 정규화 P1). 제품 스캔 1순위 아님 |

## 호출

```text
.../api/{KEY}/I0760/json/{START}/{END}
.../api/{KEY}/I0760/json/{START}/{END}/SCLAS_NM=홍삼
```

## 응답 필드

| 변수 | 한글 | 용도 |
|------|------|------|
| `HELT_ITM_GRP_CD` | 건강 항목 그룹 코드 | 그룹 키 |
| `HELT_ITM_GRP_NM` | 건강 항목 그룹 명 | 그룹 라벨 |
| `LCLAS_CD` / `LCLAS_NM` | 대분류 코드/명 | taxonomy |
| `MLSFC_CD` / `MLSFC_NM` | 중분류 코드/명 | taxonomy |
| `SCLAS_CD` / `SCLAS_NM` | 소분류 코드/명 | **원료 표준명 후보** |

## Vita Guard 매핑

| 대상 | 방법 |
|------|------|
| `ingredients.name` / `name_normalized` | `SCLAS_NM` (또는 계층 path) |
| C003 `RAWMTRL_NM` | 자유 텍스트 → I0760 소분류와 fuzzy/exact 매칭 |
| product_ingredients | 함량은 C003 파싱; 표준명은 I0760 |

`source_system` 예: `mfds_nutrition_db` (design 확장 시).

## 제품 스캔과의 관계

```text
스캔/OCR → 제품(C003) 매칭
              ↓
        원재료 문자열
              ↓
        I0760 으로 표준 원료·분류 부착 (enrichment)
```

카탈로그 dump 우선순위: **C003 → C005 → I0490**. I0760은 원료 사전 동기화(상대적으로 소량·저빈도).

## 라이선스 메모

상세 비고: 출처표시 / 상업·비상업 이용 / 2차적 저작물 작성 가능(이용허락범위 문구). 앱 내 출처 표기 유지.
