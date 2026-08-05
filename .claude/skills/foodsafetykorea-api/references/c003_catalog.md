# C003 — 건강기능식품 품목제조신고(원재료)

## 메타

| 항목 | 값 |
|------|-----|
| 서비스ID | **C003** |
| 이름 | 건강기능식품 품목제조신고(원재료) |
| 상세 | https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=C003 |
| 용도 | Vita Guard **카탈로그 본체** (`mfds_catalog`) |

## 호출

```text
.../api/{KEY}/C003/json/{START}/{END}
.../api/{KEY}/C003/json/{START}/{END}/PRDLST_NM=오메가
```

### 주요 필터 파라미터 (요청)

| 변수 | 설명 |
|------|------|
| `PRDLST_REPORT_NO` | 품목제조(신고)번호 |
| `PRDLST_NM` | 품목명 |
| `BSSH_NM` | 업소명 |
| `LCNS_NO` | 인허가번호 |
| `PRMS_DT` | 보고일자 |
| `CHNG_DT` | 변경일자 (지원 시) |

## 응답 필드

| 변수 | 한글 | Vita Guard 매핑 |
|------|------|-----------------|
| `LCNS_NO` | 인허가번호 | source / source_source_links |
| `BSSH_NM` | 업소명 | `products.manufacturer_name` |
| `PRDLST_REPORT_NO` | 품목제조번호 | `products.report_no` |
| `PRDLST_NM` | 품목명 | `products.name` |
| `PRMS_DT` | 보고일자 | meta |
| `POG_DAYCNT` | 소비기한 문구 | meta / how_to |
| `DISPOS` | 성상 | `products.form` 후보 |
| `NTK_MTHD` | 섭취방법 | `products.how_to_take_text` |
| `PRIMARY_FNCLTY` | 주된기능성 | `product_claims.claim_text` |
| `IFTKN_ATNT_MATR_CN` | 섭취시주의사항 | `products.timing_text` 등 |
| `CSTDY_MTHD` | 보관방법 | meta |
| `SHAP` | 형태 | `products.form` |
| `STDR_STND` | 기준규격 | meta |
| `RAWMTRL_NM` | 원재료 | ingredients 파싱 소스 |
| `CRET_DTM` | 최초생성일시 | meta |
| `LAST_UPDT_DTM` | 최종수정일시 | content_hash 보조 |
| `PRDT_SHAP_CD_NM` | 제품형태 | `products.form` |

## external_key 전략

1. 가능하면 API 안정 PK  
2. 아니면 `PRDLST_REPORT_NO` (1:N 주의 — barcode와 composite)  
3. 부족 시 `comp:` + sha256(name|mfr|barcode)

## 주의

- **바코드 필드 없음** → C005 / I2570 조인
- 원재료·기능성은 자유 텍스트 다수 → completeness 휴리스틱 적용
- claims 권위 소스: `mfds_catalog` wipe-and-replace 허용
