---
title: Edge-Functions
tags: [edge, supabase, jobs]
status: active
updated: 2026-08-04
---

# Edge-Functions

> 경로: `supabase/functions/`. Shared: `_shared/adapters/*`, `auth.ts`, `barcodes.ts`, `cors.ts`.

## Deployed (repo)

| Function | Trigger | 역할 |
|----------|---------|------|
| `catalog-sync` | cron secret | MFDS catalog adapter → upsert products/links/claims |
| `catalog-resolve` | client anon/JWT | 스캔 miss → C005/C003 → products upsert (cascade step 3) |
| `issues-sync` | cron secret | issues adapter → link → enqueue Confirmed notifications |
| `issue-push` | cron secret | claim outbox → Expo Push |
| `account-delete` | user JWT | purge user data + Auth Admin delete |

## Adapters (`_shared/adapters/`)
`mfds_catalog`, `mfds_issues`, `barcode_map`, `issue_link`, `issue_outbox`, `issue_push`, `merge`, `content_hash`, `types`

## Cron auth pattern
- HTTP to Edge with **service role Authorization** + **`x-cron-secret`**
- Never put service role in mobile bundle

## catalog-resolve
- Design: [[카탈로그-resolve-cascade]] · `docs/design-catalog-resolve-cascade.md`
- Secrets: `FOODSAFETYKOREA_KEY`, `FF_LIVE_MFDS_CATALOG=true`
- Deploy: `supabase functions deploy catalog-resolve --project-ref fxmxhcyfkokagplitdgi`

## Optional / design (not all may be deployed)
`match-assist` (JWT + flag), enrichment-pass, raw-payload-cleanup

## Account delete
- Deploy: `supabase functions deploy account-delete --project-ref fxmxhcyfkokagplitdgi`
- Secrets: function README
- Client: Settings → confirm → Edge

## 관련
- [[Trust-Watch]] · [[Ops-부트스트랩]] · [[Ops-푸시-EAS]] · [[보안-RLS]] · [[인덱스 (MOC)]]
