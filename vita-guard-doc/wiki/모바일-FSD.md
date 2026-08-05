---
title: 모바일-FSD
tags: [mobile, fsd, client]
status: active
updated: 2026-08-04
---

# 모바일-FSD

> `apps/mobile` — Expo Router thin routes + FSD-lite. Import: only downward.

## 레이어

| Layer | 책임 | 경로 |
|-------|------|------|
| `app/` | route files only | `apps/mobile/app/` |
| `pages/` | screen composition | `src/pages/` |
| `widgets/` | multi-feature UI | `src/widgets/` |
| `features/` | interactions | `src/features/` |
| `entities/` | domain + API + zod | `src/entities/` |
| `shared/` | supabase, query, ui, i18n, legal | `src/shared/` |

## Pages
`home`, `scan`, `search`, `stack`, `product-detail`, `pending` (+ detail)

## Features (구현 맵)
| Feature | 역할 |
|---------|------|
| `auth` | context, OTP schemas, auth-gate, dev-session |
| `scan-barcode` | CameraView, match barcode |
| `search-product` | match products list |
| `ocr-label` | stretch; flag-gated |
| `product-confirm` | ConfirmProductSheet |
| `product-detail` | detail hook |
| `stack-today` / `stack-edit` | Today stack + mutations |
| `check-in` | Model A + offline queue |
| `dose-alarms` | local schedule, permissions, interval-guard |
| `pending-queue` | list + submit sheet |
| `push-register` | `user_devices` upsert |
| `account` | delete-account → Edge |

## Entities
`product`, `stack`, `intake`, `pending`, `device`, `app-config`

## Widgets
`today-stack`, `trust-badge`, `alarms` (PermissionBanner)

## Shared 핵심
- `shared/api/supabase.ts`
- `shared/query/*` TanStack Query
- `shared/i18n/ko.ts`
- `shared/observability/*` Sentry optional + funnels
- scheme: **`vitaguard://`**

## Deep links
| Path | Screen |
|------|--------|
| `vitaguard://products/:id` | product detail |
| `…/issues/:issueId` | detail + issue highlight |
| `vitaguard://stack` | stack tab |
| `vitaguard://pending/:id` | pending (auth required) |

Auth-gated: `returnTo` 저장 → OTP → `router.replace(returnTo)`.

## 관련
- [[인증-Auth]] · [[알람-체크인]] · [[카탈로그-매칭]] · [[모노레포-구조]] · [[인덱스 (MOC)]]
