# Environment & license

## URLs

| | |
|--|--|
| API base | `https://api.ods.od.nih.gov/dsld` |
| Swagger UI | `https://api.ods.od.nih.gov/dsld/v9/` |
| DSLD web | `https://dsld.od.nih.gov/` |

## Auth

**기본 읽기: API 키 불필요.**  
익명 IP 기준으로도 호출 가능 (우리는 `Authorization` 없이 사용 중).

선택: **data.gov API key** (`DSLD_API_KEY`) 를 발급하면 한도 상향.  
가이드: https://dsld.od.nih.gov/api-guide  
(Higher limit signup via data.gov Developer Network.)

### 키 배치 (Vita Guard)

| 변수 | 허용 | 금지 |
|------|------|------|
| (키 없음) 기본 호출 | Edge, scripts | — |
| `DSLD_API_KEY` (선택) | **Edge secrets / scripts / 서버 env** | `apps/mobile/.env`, `EXPO_PUBLIC_*`, 클라이언트 번들 |
| `DSLD_USER_AGENT` | Edge / scripts (권장) | 시크릿 아님 |

키 값 로그·커밋 금지. MFDS `FOODSAFETYKOREA_KEY` 와 동일하게 **server-only**.
## License

CC0 1.0 Public Domain Dedication (API UI).  
Still attribute in UI for transparency:

> NIH DSLD (https://dsld.od.nih.gov/) — US dietary supplement labels

## Rate limits (공식)

출처: [DSLD API Guide](https://dsld.od.nih.gov/api-guide)

| 접근 | 한도 |
|------|------|
| **키 없음** (Anyone / per IP) | **1,000 requests / hour / IP** |
| **API key** (data.gov) | **10,000 requests / hour** |
| 한도 초과 | 키(또는 접근) **약 1시간 temporary block** |

- 대부분의 앱은 1,000/h 로 충분하다고 가이드에 명시.
- 대량 덤프·연속 스크래핑 금지; label id 캐시 권장.
- Vita Guard 스캔 경로: 1 바코드 ≈ search 수 회 + `label/{id}` 수 회 → **제품당 수~십수 req**.  
  Edge 공유 IP면 동시 사용자 많을 때 1,000/h 를 의식할 것.

## Etiquette (우리 구현)

- User-Agent 설정 (`VitaGuard/…`)
- 후보 label 조회 상한 (e.g. MAX_LABELS ≈ 12)
- thin/miss 일 때만 DSLD 호출 (rich DB hit는 스킵)
- 필요 시 data.gov 키로 10k/h 상향
