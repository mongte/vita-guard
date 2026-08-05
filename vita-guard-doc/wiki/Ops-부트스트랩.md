---
title: Ops-부트스트랩
tags: [ops, bootstrap, supabase]
status: active
updated: 2026-08-04
---

# Ops-부트스트랩

> 원격 Supabase 프로젝트 연결·마이그레이션·시드. 로컬 Docker `supabase start` 대신 remote.

## Project
- Ref: `fxmxhcyfkokagplitdgi`
- Doc: `raw/docs/ops/bootstrap.md`
- Script: `./scripts/bootstrap-remote.sh`

## Steps (요약)
1. `supabase login` (or `SUPABASE_ACCESS_TOKEN`)
2. `supabase link --project-ref fxmxhcyfkokagplitdgi`
3. `supabase db push` (timestamp order migrations)
4. Deploy Edge functions + secrets
5. Seed fixtures / `scripts/seed-catalog.ts`
6. Mobile `.env`: anon URL/key only — **never service_role**

## Migrations (order)
1. `…catalog_issues.sql`
2. `…user_domain.sql`
3. `…definer_role_rpcs.sql`
4. cron comments (catalog / issues / issue-push)
5. `…issue_push_claim.sql`
6. match-photos storage + pending photo owner

## Offline seed
`cd scripts && npx tsx seed-catalog.ts --sql-out out/seed-fixtures.sql`

## Related ops
- Rate limits / scrape: `raw/docs/ops/rate-limits-and-scrape-monitoring.md`
- Manual issue link: `raw/docs/ops/manual-issue-link.md`
- app_config seeds: [[Feature-Flags]]

## 관련
- [[Edge-Functions]] · [[스키마-카탈로그]] · [[Ops-푸시-EAS]] · [[인덱스 (MOC)]]
