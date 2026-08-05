# 지금 바로 원격 스키마 + 시드 (스캔 복구)

**상태 (2026-08-04 점검):** 원격 프로젝트에 `products` / `match_products` 가 없음.  
로컬에 **service_role / access token 이 없어** CLI 자동 적용은 불가 → **Dashboard SQL 1회**로 적용.

## A. 마이그레이션 (필수, 1회)

1. 브라우저: https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi/sql/new  
2. 파일 열기: `scripts/out/bootstrap-remote.sql` (전체 복사)  
3. SQL Editor에 붙여넣기 → **Run**  
4. 에러 없이 끝나면 OK  
   - 이미 일부 적용된 경우 중복 객체 에러 가능 → 해당 구간 스킵하거나 `db push` 로 전환

재생성:

```bash
pnpm bootstrap:sql
```

## B. 카탈로그 시드 (필수)

### 방법 1 — service_role 로 CLI (권장)

```bash
export SUPABASE_URL=https://fxmxhcyfkokagplitdgi.supabase.co
export SUPABASE_SERVICE_ROLE_KEY='Dashboard → Settings → API → service_role'
pnpm seed:apply
```

### 방법 2 — SQL 붙여넣기

1. `scripts/out/seed-catalog.sql` 전체 (또는 분할)  
2. SQL Editor → Run  
3. 포함 바코드 예:
   - `8801234567001` (픽스처)
   - **`898220013302`** (사용자 실물 Omega-3 병)

재생성:

```bash
pnpm seed:sql
```

## C. 앱 재테스트

```bash
pnpm mobile -- -c
```

1. **로그인 없이 스캔 가능** (`match_products` / `get_product_detail` → anon 허용). 스택 저장만 OTP 필요.  
2. 스캔: **`898220013302`** 또는 픽스처 `8801234567001`  
3. 기대: 제품 상세 → 스택 추가 → 알람 시트  

## CLI 대안 (로그인 가능한 경우)

```bash
supabase login
supabase link --project-ref fxmxhcyfkokagplitdgi
supabase db push
export SUPABASE_URL=https://fxmxhcyfkokagplitdgi.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=...
pnpm seed:apply
```

## 보안

- `service_role` / DB password 는 **앱 `.env`에 넣지 말 것**  
- 모바일은 `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable) 만  
