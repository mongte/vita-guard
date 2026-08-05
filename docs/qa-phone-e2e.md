# Phone E2E — 스캔 → 제품 정보 → 섭취 안내 → 알람

실기기(Expo Go 또는 dev build)에서 영양제 바코드를 찍고 스택·로컬 알람까지 확인하는 체크리스트.

## 스캔 런타임 (바코드 전용)

```text
CameraView onBarcodeScanned
  → normalizeBarcode (숫자만, SQL normalize_barcode 동일)
  → match_products(query_barcode=…, query_text=null, ocr_tokens=null)
  → SQL exclusive: WHERE products.barcode = q  (hit 1건 or empty)
  → miss 시 fuzzy 없음 → UI “검색으로 찾기”
  → hit 1건 → /product/:id?view=summary&from=scan
  → hit 여러 건은 RPC limit 1이라 사실상 단일
```

**바코드로만 매칭된다.** 이름/OCR은 스캔 경로에서 쓰지 않음.  
검색 탭 hit → `/product/:id?view=summary&from=search`.  
Trust 이슈 deep link → `?issueId=` only (**never** `view=summary`).  
Optional analytics: `product_view_mode_impression` / `product_view_mode_toggle` (`productFunnel`).

## 사전 조건

1. **Supabase 클라이언트 키**
   - `apps/mobile/.env`
   - `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - **JWT anon 키** (보통 `eyJ…` 로 시작, 수십 자 이상). `your-anon-key-here` 면 `not_configured` → “바코드 조회 실패”
   - Dashboard → Project Settings → API → `anon` `public`
2. **카탈로그 시드** (픽스처) — DB에 barcode 행이 있어야 hit
   ```bash
   # 리포 루트 — SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
   pnpm seed:apply
   ```
3. **로그인** — 현재 **불필요** (anon `match_products` / `get_product_detail` 허용, `ff_anon_search=true`).
   스택·섭취 기록·미등록 요청만 로그인 필요.  
   Dev bypass 세션은 JWT가 아니라 **RPC 실패**할 수 있음 → 실제 OTP 로그인 필요.
4. **앱 실행**
   ```bash
   pnpm mobile
   # 카메라 스캔은 실기기. 웹은 스캔 미지원 → 검색 탭 사용
   ```

### Expo Go 제한 (SDK 53+)
- **로컬 복용 알람** (`expo-notifications` schedule) — Expo Go에서 동작 (경고 WARN 가능)
- **원격 Trust 푸시** — Expo Go **미지원**. 토큰 등록을 스킵함 (Android에서 ERROR 로그 방지)
- Trust 원격 푸시 E2E는 **EAS development build** 필요 (`docs/ops/eas-push.md`)

## 테스트용 픽스처 바코드

`scripts/fixtures/products.normalized.json` 시드 후:

| 바코드 | 제품 (예) |
|--------|-----------|
| `8801234567001` | 칼슘 프리미엄 츄어블 |
| `8801234567002` | (공유 report_no 변형) |
| `8809999000001` | 픽스처 샘플 |

실물 건기식 바코드는 **live MFDS seed 후** 매칭 (Phase 0). 픽스처 바코드는 인쇄/다른 폰 화면에 표시해 카메라로 스캔.

## Happy path

1. **스캔** 탭 → 카메라 권한 허용 → 바코드 정렬  
2. 매칭 성공 → **제품 상세** (1일 섭취량·섭취 방법·기능성·원료)  
3. **내 스택에 추가 (확인)** → **Step 1** 제품 확인 (identity + 섭취 안내)  
4. **다음: 알람 설정** → **Step 2** AlarmSchedulePicker (카탈로그 기반 프리필; 다회차 가능)  
5. 시각/요일 조정 또는 기본 유지 후 **추가 완료**  
6. **스택 탭** + 성공 토스트 (강제 편집 시트 없음 — 항목 탭으로 수동 편집)  
7. 알림 권한 배너에서 **허용** (로컬 dose 알람)  
8. 홈/스택에서 체크인 가능 (Model A: 하루 1회)  
9. 설정 또는 OS 알림 목록에 로컬 스케줄 반영 여부 확인 (프리필 시각 등)

### 다회차 / 알람 끄기

- 카탈로그 `1일 2회` 제품: Step 2에 2개 시각 프리체크 → 저장 후 스택 행 `schedule_times` 2개  
- “알람 끄기” 토글 후 저장 → `schedule_times=[]` · 로컬 dose 알림 없음  
- 교체(swap): Step 2 동일 표시 · 새 제품 파서 기본값 (이전 시각 자동 유지 없음)

## Miss path

1. 카탈로그에 없는 바코드 → “검색으로 찾기”  
2. 검색 0건 → 목록에 없음 → pending (선택)

## 실패 시

| 증상 | 확인 |
|------|------|
| not_configured | anon key |
| not_authenticated | OTP 로그인 |
| 바코드 miss | seed `--apply`, 바코드 정규화(숫자만) |
| 알람 안 울림 | 알림 권한, schedule_times 비어 있지 않은지, OS 절전 |
| 확인 후 편집 시트 안 열림 | **정상 (PR-S3)** — 스케줄은 confirm Step 2에서 저장. 수동으로 스택 항목 탭 |
| 토스트 안 보임 | `stack?toast=add|add_quiet|swap|swap_quiet` · consecutive add resets after query clear |
| 알람 끄기 후 토스트 | `add_quiet` / `swap_quiet` — 알람 약속 문구 없음 |

## 관련 코드

- `features/scan-barcode` → `pages/scan`
- `pages/product-detail` + `product-confirm` (two-step)
- `entities/stack` write contract (`alarmsDisabled` → `[]`; omit → defaults)
- `features/dose-alarms` parser + AlarmSchedulePicker + 로컬 스케줄
- `pages/stack` `?toast=` post-add · optional `?edit=`
