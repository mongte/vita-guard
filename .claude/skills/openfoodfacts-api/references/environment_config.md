# Environment & licence

## 환경 변수

| 변수 | 필수 | 설명 |
|------|------|------|
| `OPENFOODFACTS_USER_AGENT` | 권장 | `AppName/Version (email)` — **미설정 시 밴 위험** |
| `OPENFOODFACTS_BASE_URL` | 선택 | 기본 `https://world.openfoodfacts.org` |
| `OPENFOODFACTS_USER_ID` | 쓰기만 | 계정 **username** (이메일 금지) |
| `OPENFOODFACTS_PASSWORD` | 쓰기만 | 비밀번호 — 로그/커밋 금지 |
| `OPENFOODFACTS_APP_NAME` | 쓰기 권장 | 기여 추적용 |
| `OPENFOODFACTS_APP_VERSION` | 쓰기 권장 | e.g. `0.1` |
| `OPENFOODFACTS_APP_UUID` | 쓰기 권장 | 유저별 salt UUID |

**API 키 없음** (읽기). 식약처 키와 무관.

### 이 프로젝트 위치 (서버 / 스크립트 우선)

| 변수 | 허용 위치 | 금지 |
|------|-----------|------|
| `OPENFOODFACTS_USER_AGENT` | Edge env, scripts, 리포 루트 `.env` (권장 기본값 코드에도 있음) | — |
| `OPENFOODFACTS_USER_ID` / `PASSWORD` (쓰기) | **scripts / 서버 전용** | `apps/mobile/.env`, 클라이언트 번들 |
| 기타 OFF 자격증명 | Edge / scripts | 모바일 제품 경로 |

읽기 전용 cascade는 Edge `catalog-resolve`에서 호출한다.  
**MFDS `FOODSAFETYKOREA_KEY` 와 무관** — 그 키도 모바일에 두지 말 것.

```bash
# 리포 루트 .env 또는 Edge/scripts (apps/mobile 아님)
OPENFOODFACTS_USER_AGENT=VitaGuard/0.1 (dev@example.com)
# OPENFOODFACTS_BASE_URL=https://world.openfoodfacts.org
# OPENFOODFACTS_USER_ID=     # write only — server/scripts
# OPENFOODFACTS_PASSWORD=    # write only — server/scripts; never commit
```

## Deployments

| | URL | 비고 |
|--|-----|------|
| Prod | https://world.openfoodfacts.org | 실데이터 |
| Staging | https://world.openfoodfacts.net | Basic `off`/`off`; 계정 DB 별도 |

개발·실험은 **스테이징** 권장 (쓰기 테스트 시 특히).

## 라이선스 (재사용)

사용 전: https://world.openfoodfacts.org/terms-of-use

| 대상 | 라이선스 |
|------|----------|
| Database | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1.0/) |
| Contents | [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1.0/) |
| Images | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |

### 조건 요약

1. **Attribution** — UI/문서에 Open Food Facts + 링크 + ODbL 고지  
2. **Share-alike (ODbL)** — OFF 데이터를 합쳐 **파생 DB를 배포**하면 동일 오픈 조건  
3. 상업적 이용 **가능** (조건 준수 시)

### UI 고지 예 (한글)

> 이 정보는 Open Food Facts(https://world.openfoodfacts.org) 데이터를 포함하며 Open Database License(ODbL)로 제공됩니다.

## 사용 고지 폼 (권장)

https://docs.google.com/forms/d/e/1FAIpQLSdIE3D8qvjC_zRJw1W8OmuHhsWJ_NSckiiniAHlfaVwUZCziQ/viewform  
트래픽·용도 파악용. 대규모 트래픽 전 작성 권장.

## Rate limits

| 요청 | 한도 |
|------|------|
| Product read | 15 / min / IP (또는 유저) |
| Search | 10 / min / IP |
| 대량 | CSV/JSONL export 사용 |

연락: reuse@openfoodfacts.org

## 품질 면책

자발 기여 데이터 — **정확성 보장 없음**. 건기식 공식 데이터(MFDS) 대체 아님.  
Vita Guard: 건강 효능 문구로 사용 금지; legal disclaimer 유지.
