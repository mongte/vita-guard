# I2570 — 유통바코드

## 메타

| 항목 | 값 |
|------|-----|
| 서비스ID | **I2570** |
| 이름 | 유통바코드 |
| 상세 | https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=656&show_cnt=10&start_idx=1&svc_no=I2570&svc_type_cd=API_TYPE06 |
| 용도 | 바코드 → 품목보고번호/제품명 보강 (C005와 병행) |

## 호출

```text
.../api/{KEY}/I2570/json/{START}/{END}
.../api/{KEY}/I2570/json/{START}/{END}/BRCD_NO=8801234567890
```

## 응답 필드

| 변수 | 한글 | 매핑 |
|------|------|------|
| `BRCD_NO` | 바코드번호 | `products.barcode` |
| `PRDLST_REPORT_NO` | 품목보고번호 | join → C003 |
| `CMPNY_NM` | 회사명 | manufacturer 보조 |
| `PRDT_NM` | 제품명 | name 보조 |
| `LAST_UPDT_DTM` | 최종수정일시 | meta |
| `PRDLST_NM` | 품목분류_소분류 | category |
| `HRNK_PRDLST_NM` | 품목분류_중분류 | category |
| `HTRK_PRDLST_NM` | 품목분류_대분류 | category |

## 중요 고지 (원문 요지)

유통바코드 정보는 대한상공회의소 유통물류진흥원 유료 정보 기반이며, **2018년 이후 최신화가 중단**되었을 수 있음.  
→ **C005를 1순위 바코드 소스**, I2570은 보조·레거시.

## C005 vs I2570

| | C005 | I2570 |
|--|------|-------|
| 바코드 필드 | `BAR_CD` | `BRCD_NO` |
| 신고번호 | `PRDLST_REPORT_NO` | `PRDLST_REPORT_NO` |
| 최신성 | 상대적 우선 | 레거시 가능 |
| 우선순위 | **1** | 2 (fill-empty only) |
