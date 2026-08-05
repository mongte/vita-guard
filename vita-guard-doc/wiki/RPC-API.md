---
title: RPC-API
tags: [rpc, api, supabase]
status: active
updated: 2026-08-04
---

# RPC-API

> SECURITY DEFINER, owner = **`definer_role`**. 마이그레이션: `20260803150000_definer_role_rpcs.sql`.

## Client-facing RPCs

| RPC | 용도 | Rate limit key |
|-----|------|----------------|
| `match_products` | 바코드/이름/OCR 매칭 | `rpc_limit_match_products` (default 60/h) |
| `get_product_detail` | 상세 + claims/ingredients/issues | `rpc_limit_get_product_detail` (120/h) |
| `get_my_stack_today` | Home Today hydrate | — |
| `get_app_config` | feature flags JSON | authenticated only |

Helpers: `normalize_barcode`, `assert_rpc_rate_limit` (+ table `rpc_rate_buckets`).

## Home Today shape (개념)

```ts
supabase.rpc('get_my_stack_today', { p_taken_on: localTodayInProfileTz })
// → stack_item + product fields + intake_today + trust_issues + schedule…
```

## REST (RLS)
| Resource | Ops |
|----------|-----|
| `user_stack_items` | CRUD / soft deactivate (owner) |
| `intake_logs` | upsert/delete |
| `pending_products` | insert open, cancel |
| `user_devices` | upsert |

## Service / cron only
| Mechanism | 용도 |
|-----------|------|
| `claim_issue_notifications` | issue-push claim (SKIP LOCKED) |
| `expire_stale_issue_notifications` | lease reclaim |
| Edge + service JWT | sync / push / promote |

## Auth policy
- MVP: match/detail **login required** (`ff_anon_search=false`)
- Mutations: user JWT

## 관련
- [[카탈로그-매칭]] · [[보안-RLS]] · [[Feature-Flags]] · [[스키마-유저-도메인]] · [[인덱스 (MOC)]]
