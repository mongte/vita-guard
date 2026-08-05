---
title: QA-체크리스트
tags: [qa, testing]
status: active
updated: 2026-08-04
---

# QA-체크리스트

> 상세 체크리스트는 raw docs. 여기는 진입점 + 핵심 게이트.

## Local alarms
- Doc: `raw/docs/qa-local-alarms.md`
- Permission grant, schedule_times fire, interval suppress, offline check-in
- Multi-dose Model A (alarms ≠ check-ins); soft-cap 56 / multi-item → rolling7 `:dN`; `alarmFunnel` events

## Trust push
- Doc: `raw/docs/qa-push.md`
- EAS build only; `ff_push_trust=true` for send tests
- Device register, suppress rules, claim/lease, deep link

## Perf
- Doc: `raw/docs/perf-baseline.md`
- Scripts: seed N≥10k → `perf-match-baseline.ts`
- Targets: exact &lt;500ms p95; fuzzy &lt;1.5s

## RLS / RPC SQL tests
- `supabase/tests/rls_*.md`, `rpc_match_exclusive.md`, `issue_outbox_reopen.md`, `match_photos_storage.md`

## CI
`pnpm ci` = lint + typecheck + no service_role in mobile

## 관련
- [[알람-체크인]] · [[Ops-푸시-EAS]] · [[카탈로그-매칭]] · [[인덱스 (MOC)]]
