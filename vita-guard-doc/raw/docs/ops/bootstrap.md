# Vita Guard — 원격 Supabase 부트스트랩

**Project:** [`fxmxhcyfkokagplitdgi`](https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi)  
**Goal:** 마이그레이션 적용 → Edge Functions 배포 → 픽스처 시드 → 모바일 `.env` 연결

> 이 머신에 Docker가 없으므로 **로컬 `supabase start` 대신 원격 프로젝트**를 사용한다.

---

## 1. CLI 로그인

```bash
# 브라우저 로그인 (대화형)
supabase login

# 또는 토큰만 설정 (CI/비대화형)
export SUPABASE_ACCESS_TOKEN=<personal-access-token>
# 토큰: https://supabase.com/dashboard/account/tokens
```

## 2. 프로젝트 링크

```bash
cd /path/to/vita-guard
supabase link --project-ref fxmxhcyfkokagplitdgi
# DB password 요청 시 대시보드 Settings → Database 에서 확인/리셋
```

## 3. 마이그레이션 푸시

```bash
supabase db push
# 또는 검토 후
supabase db push --dry-run
```

적용 순서(이미 파일 타임스탬프 순):

1. `20260803131311_catalog_issues.sql`
2. `20260803140000_user_domain.sql`
3. `20260803150000_definer_role_rpcs.sql`
4. cron comments / issue push claim / storage / photo_path owner

## 4. Edge Functions 배포

```bash
supabase functions deploy account-delete --project-ref fxmxhcyfkokagplitdgi
supabase functions deploy catalog-sync --project-ref fxmxhcyfkokagplitdgi
supabase functions deploy issues-sync --project-ref fxmxhcyfkokagplitdgi
supabase functions deploy issue-push --project-ref fxmxhcyfkokagplitdgi
```

Secrets (대시보드 Edge Function secrets 또는 CLI):

| Secret | 용도 |
|--------|------|
| `SUPABASE_URL` | 보통 자동 주입 |
| `SUPABASE_ANON_KEY` | JWT verify |
| `SUPABASE_SERVICE_ROLE_KEY` | purge / outbox claim |
| `CRON_SECRET` | catalog-sync / issues-sync / issue-push 헤더 검증용 (설정 권장) |

Auth → Email OTP 활성화 확인 (6자리, 디자인 KD24).

## 5. 카탈로그 시드 (픽스처)

```bash
# 루트
export SUPABASE_URL=https://fxmxhcyfkokagplitdgi.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=<service_role secret>   # 절대 앱에 넣지 말 것

cd scripts && npm i
npx tsx seed-catalog.ts                 # dry-run
npx tsx seed-catalog.ts --apply         # 실적용
npx tsx test-adapters.ts
npx tsx test-issue-link.ts
```

또는 SQL 덤프만 생성:

```bash
npx tsx seed-catalog.ts --sql-out /tmp/vita-seed.sql
# SQL Editor / psql 로 적용
```

## 6. 모바일 환경

```bash
cp apps/mobile/.env.example apps/mobile/.env
# EXPO_PUBLIC_SUPABASE_URL=https://fxmxhcyfkokagplitdgi.supabase.co
# EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
pnpm install
pnpm --filter mobile start
```

**Keys 위치:** Dashboard → Project Settings → API  
- `anon` `public` → 앱  
- `service_role` → 시드/Edge only (git·앱 금지)

## 7. 검증 체크리스트

- [ ] 이메일 OTP 로그인
- [ ] 검색 (`match_products`) 결과 표시
- [ ] 스택 추가 → Home Today
- [ ] 로컬 알람 권한 (실기기)
- [ ] Trust 배지 (Confirmed/Possible) — 픽스처 이슈 시드 후
- [ ] 계정 삭제 Edge 호출

## 8. 아직 하지 않는 것 (의도)

- 실 MFDS live ingest (`FF_LIVE_MFDS_*`) — Phase 0 counsel exit 후
- `ff_push_trust=true` 프로덕션 — QA 후
- `ff_ocr_enabled=true` — stretch; 기본 off
