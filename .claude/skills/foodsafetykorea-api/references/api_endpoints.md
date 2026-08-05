# API 엔드포인트 공통 규약

## URL

```text
http://openapi.foodsafetykorea.go.kr/api/{KEY}/{SERVICE_ID}/{TYPE}/{START}/{END}
http://openapi.foodsafetykorea.go.kr/api/{KEY}/{SERVICE_ID}/{TYPE}/{START}/{END}/{PARAM}={VALUE}&{PARAM2}={VALUE2}
```

| 토큰 | 설명 |
|------|------|
| `KEY` | `FOODSAFETYKOREA_KEY` |
| `SERVICE_ID` | `C003` / `C005` / `I0490` / `I2570` / `I0760` |
| `TYPE` | `json` (권장) 또는 `xml` |
| `START` / `END` | 1-based inclusive. **한 요청 최대 1000건** (`END - START + 1 ≤ 1000`) |

## 서비스 요약

| ID | 이름 | 레퍼런스 |
|----|------|----------|
| C003 | 건강기능식품 품목제조신고(원재료) | [c003_catalog.md](./c003_catalog.md) |
| C005 | 바코드연계제품정보 | [c005_barcode.md](./c005_barcode.md) |
| I0490 | 회수.판매중지 정보 | [i0490_recall.md](./i0490_recall.md) |
| I2570 | 유통바코드 | [i2570_distribution_barcode.md](./i2570_distribution_barcode.md) |
| I0760 | 건강기능식품 영양DB | [i0760_nutrition_db.md](./i0760_nutrition_db.md) |

## 응답 형태 (JSON)

성공 시 대략:

```json
{
  "C003": {
    "total_count": "12345",
    "row": [ { "...": "..." } ],
    "RESULT": { "CODE": "INFO-000", "MSG": "정상 처리되었습니다." }
  }
}
```

- 최상위 키 = `SERVICE_ID`
- `row`: 배열 (0건이면 없거나 빈 배열)
- `total_count`: 전체 건수 문자열

## 결과 코드 (공통)

| CODE | 의미 |
|------|------|
| INFO-000 | 정상 |
| INFO-100 | 인증키 무효 |
| ERROR-300 | 필수 값 누락 |
| ERROR-301 | TYPE 누락/무효 |
| ERROR-310 | SERVICE 없음 |
| ERROR-500 | 서버 오류 (샘플키/일시장애 자주) |

## 페이지네이션

```text
page_size = 1000
for start in 1, 1001, 2001, ... while start <= total_count:
  end = min(start + page_size - 1, total_count)
  GET .../json/{start}/{end}
  sleep 0.5–1.0s
```

## Rate limit

- 서비스별 일일/호출 제한이 있을 수 있음 (상세 페이지 `API호출제한` 참고; C003 예: 1000)
- 정중히 **1–2 req/s** 이하 권장 (Vita Guard Phase0)

## 보안

- 키·PII(연락처 등) 커밋 금지
- I0490 `TELNO`/`ADDR` 등은 저장 시 strip 검토 (counsel T8)
