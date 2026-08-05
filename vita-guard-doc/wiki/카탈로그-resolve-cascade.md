---
title: 카탈로그-resolve-cascade
tags: [catalog, offline, barcode, mfds, edge]
status: active
updated: 2026-08-04
---

# 카탈로그 resolve cascade

> 스캔 바코드: **로컬 JSON → DB RPC → API(Edge) → miss**. 앱 업데이트 시 DB→JSON export.

## Pipeline

```text
1. offline_json   apps/mobile/assets/catalog/products.bundle.json  (byBarcode)
2. db_rpc         match_products(query_barcode)                    (exact only)
3. api_live       Edge catalog-resolve → C005/C003 → products upsert
4. miss           검색 CTA / pending_products
```

설계 전문: `raw/docs/design-catalog-resolve-cascade.md` (repo: `docs/design-catalog-resolve-cascade.md`).

**해외 제품 한국어:** resolve/ingest 서버 L0/L1 로컬라이즈 — `docs/design-catalog-ko-localization.md` · [[카탈로그-ko-localization]].

## Client

- `features/scan-barcode/resolve-product.ts` — cascade
- `entities/product/offline-catalog.ts` — bundle index
- `entities/product/catalog-resolve-api.ts` — Edge invoke

## Server

- `supabase/functions/catalog-resolve/` — live fill (FF_LIVE_MFDS_CATALOG + FOODSAFETYKOREA_KEY)

## Export (앱 업데이트)

**정책: full_catalog** — 용량 제한 없음. 활성 제품 전량 + claims/ingredients.

```bash
pnpm catalog:export:fixtures   # fixtures → mobile assets (full)
pnpm catalog:export            # remote DB → mobile assets (service_role, full)
```

## 관련

- [[카탈로그-매칭]] · [[Edge-Functions]] · [[Phase0-MFDS]] · [[Ops-부트스트랩]]
