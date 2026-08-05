# C005 — 바코드연계제품정보

## 메타

| 항목 | 값 |
|------|-----|
| 서비스ID | **C005** |
| 이름 | 바코드연계제품정보 |
| 상세 | https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=C005 |
| 용도 | `products.barcode` 보강, 스캔 exact match (`barcode_map` / catalog merge) |

## 호출

```text
.../api/{KEY}/C005/json/{START}/{END}
.../api/{KEY}/C005/json/{START}/{END}/BAR_CD=8801234567890
.../api/{KEY}/C005/json/{START}/{END}/PRDLST_REPORT_NO=20140010001
```

## 응답 필드

| 변수 | 한글 | 매핑 |
|------|------|------|
| `PRDLST_REPORT_NO` | 품목보고(신고)번호 | join key → C003 / `report_no` |
| `PRMS_DT` | 보고(신고일) | meta |
| `END_DT` | 생산중단일 | is_active 힌트 |
| `PRDLST_NM` | 제품명 | name 보조 |
| `POG_DAYCNT` | 소비기한 | meta |
| `PRDLST_DCNM` | 식품 유형 | filter (건기식) |
| `BSSH_NM` | 제조사명 | manufacturer |
| `INDUTY_NM` | 업종 | meta |
| `SITE_ADDR` | 주소 | **저장 최소화** |
| `CLSBIZ_DT` | 폐업일자 | meta |
| `BAR_CD` | 유통바코드 | `products.barcode` (`normalize_barcode`) |

## 조인

```text
C003.PRDLST_REPORT_NO  ==  C005.PRDLST_REPORT_NO
→ 동일 products.id 에 barcode upsert
source_system: barcode_map 또는 mfds 하위 링크
```

## 주의

- 바코드 커버리지 불완전할 수 있음
- 동일 신고번호에 여러 바코드(팩 사이즈) 가능 → product row 분리 또는 1:N 정책 (design: barcode preferred over bare report_no)
