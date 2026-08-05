# Phone E2E — 스캔 → 제품 정보 → 섭취 안내 → 알람

실기기(Expo Go 또는 dev build)에서 영양제 바코드를 찍고 스택·로컬 알람까지 확인하는 체크리스트.

## 스캔 런타임 (바코드 전용)

```text
CameraView onBarcodeScanned
  → normalizeBarcode (숫자만, SQL normalize_barcode 동일)
  → match_products(query_barcode=…, query_text=null, ocr_tokens=null)
  → SQL exclusive: WHERE products.barcode = q  (hit 1건 or empty)
  → miss 시 fuzzy 없음 → UI “검색으로 찾기”
  → hit 1건 → /product/:id
  → hit 여러 건은 RPC limit 1이라 사실상 단일
```

**바코드로만 매칭된다.** 이름/OCR은 스캔 경로에서 쓰지 않음.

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
3. **내 스택에 추가 (확인)** → 확인 시트에 섭취 안내 + **기본 알람 매일 09:00** 표시  
4. 확인 → **스택 탭**으로 이동 + **알람·섭취 일정 확인** 시트 자동 오픈  
5. 알림 권한 배너에서 **허용** (로컬 dose 알람)  
6. 시각/요일 수정 후 **저장**  
7. 홈/스택에서 체크인 가능  
8. 설정 또는 OS 알림 목록에 로컬 스케줄 반영 여부 확인 (매일 09:00 등)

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
| 확인 후 시트 안 열림 | `stack?edit=` 딥링크, 스택 refetch 후 item 존재 |

## 관련 코드

- `features/scan-barcode` → `pages/scan`
- `pages/product-detail` + `product-confirm`
- `entities/stack` `DEFAULT_SCHEDULE_TIMES = 09:00:00`
- `features/dose-alarms` 로컬 스케줄
- `pages/stack` `?edit=` post-add
