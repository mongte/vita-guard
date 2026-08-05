---
title: 보안-RLS
tags: [security, rls, privacy]
status: active
updated: 2026-08-04
---

# 보안-RLS

> 모든 `public` 테이블 RLS. 카탈로그는 client SELECT 금지. service_role은 서버 전용.

## 위협 모델 (요지)

| Threat | Mitigation |
|--------|------------|
| IDOR stack/logs | RLS owner + intake stack ownership CHECK |
| Pending escalate | trigger + service-only promote |
| service_role in client | never embed; **CI grep** |
| Cron abuse | x-cron-secret + service JWT |
| Catalog scrape | RPC-only + per-user rate limits (residual accepted) |
| False Trust push | Confirmed-only (KD23) |
| Over-privileged DEFINER | **`definer_role`** minimal grants (KD27) |

## definer_role
- Owns SECURITY DEFINER RPCs
- SELECT catalog; limited user reads for stack RPC
- Avoid default `postgres` owner footgun

## Client rules
- No direct `products` / `issues` / `app_config` SELECT
- Auth required for search/detail (KD29)
- Photos: private bucket; delete-after-match default

## Account purge
Edge `account-delete`: profile, stack, intake, devices, pending, storage, outbox, auth user. **No residual after delete.**

## Tests
- `supabase/tests/rls_catalog_deny.md`
- `supabase/tests/rls_user_isolation.md`
- `supabase/tests/rpc_match_exclusive.md`

## 관련
- [[RPC-API]] · [[Legal-컴플라이언스]] · [[Edge-Functions]] · [[인덱스 (MOC)]]
