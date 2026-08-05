# I0490 — 회수.판매중지 정보

## 메타

| 항목 | 값 |
|------|-----|
| 서비스ID | **I0490** |
| 이름 | 회수.판매중지 정보 |
| 상세 | https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=I0490&svc_type_cd=API_TYPE06 |
| 용도 | Trust Watch `mfds_issues` |

## 호출

```text
.../api/{KEY}/I0490/json/{START}/{END}
```

## 응답 필드

| 변수 | 한글 | 매핑 |
|------|------|------|
| `PRDTNM` | 제품명 | `issues.title` / name join |
| `RTRVLPRVNS` | 회수사유 | `issues.summary` |
| `BSSHNM` | 제조업체명 | manufacturer join |
| `ADDR` | 업체주소 | **저장 비권장** (PII 성격) |
| `TELNO` | 전화번호 | **저장 금지 권장** |
| `BRCDNO` | 바코드번호 | exact_barcode join |
| `FRMLCUNIT` | 포장단위 | meta |
| `MNFDT` | 제조일자 | meta |
| `RTRVLPLANDOC_RTRVLMTHD` | 회수방법 | body/summary |
| `DISTBTMLMT` | 유통/소비기한 | meta |
| `PRDLST_TYPE` | 식품분류 | filter |
| `IMG_FILE_PATH` | 제품사진 URL | optional |
| `PRDLST_CD` | 품목코드 | meta |
| `CRET_DTM` | 등록일 | `issues.published_at` 후보 |
| `RTRVLDSUSE_SEQ` | 회수.판매중지 일련번호 | **external_key 후보** |
| `PRDLST_REPORT_NO` | 품목제조보고번호 | **exact_report_no** Confirmed join |
| `RTRVL_GRDCD_NM` | 회수등급 | meta |
| `PRDLST_CD_NM` | 품목유형명 | meta |

## issue 매핑

| issues 컬럼 | 소스 |
|-------------|------|
| `source_system` | `mfds_issues` |
| `external_key` | `RTRVLDSUSE_SEQ` 우선 |
| `issue_type` | recall / sales_ban (문구 파싱) |
| `title` | `PRDTNM` |
| `summary` | `RTRVLPRVNS` (전문 미러 최소화) |
| `source_url` | 공식 공표 URL 가능하면 구성 |

## 제품 링크 (KD23)

1. `exact_report_no` — `PRDLST_REPORT_NO`  
2. `exact_barcode` — `BRCDNO`  
3. `name_brand` — Possible only (push 금지)

## 주의

- 연락처·주소 strip  
- 공표 전문 재게시 약관 확인 (counsel T6)  
- Confirmed push만 원격 알림
