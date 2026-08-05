# Design: Catalog resolve cascade (JSON → DB → API → bundle)

**Status:** approved for Phase-1 scaffolding (2026-08-04)  
**Goal:** 스캔한 바코드로 영양제를 **빠르게·오프라인 우선**으로 찾고, 없으면 서버 DB, 그래도 없으면 공공 API로 채워 DB를 갱신한다. 앱 릴리스마다 DB 스냅샷을 리소스 JSON으로 내보낸다.

---

## 1. Problem

현재 클라이언트는 `match_products` RPC만 호출한다.

- 네트워크·콜드 스타트 비용
- 원격 DB에 없는 실물 바코드(해외 UPC 등)는 즉시 miss
- 번들 픽스처와 원격 DB가 어긋나기 쉬움

사용자 요청 파이프라인:

```text
1) 앱 리소스 JSON (로컬)
2) 없으면 Supabase DB (match_products)
3) 없으면 Edge catalog-resolve:
     a) MFDS C005 (+ C003)
     b) C005 miss → Open Food Facts (ODbL, attribution)
     → DB upsert + product_source_links
4) 앱 업데이트 시 DB → JSON 번들 export
```

---

## 2. Principles

| # | 원칙 |
|---|------|
| P1 | **Barcode exact only** on scan path (existing KD). JSON / DB / API 모두 exact barcode. Fuzzy는 검색 화면 전용. |
| P2 | **API 키는 서버만** — 모바일은 MFDS/OpenAPI 키를 갖지 않는다. Edge `catalog-resolve` + service_role. |
| P3 | **정규화 단일 스키마** — `NormalizedProduct` (`_shared/adapters/types.ts`) + merge priority (`mfds_catalog > barcode_map > manual`). |
| P4 | **번들은 full catalog** — 용량 제한 없음. 활성·검색 가능 제품 전량 + claims/ingredients 포함. |
| P5 | **출처 투명** — UI/관측에 `resolve_source`: `offline_json` \| `db_rpc` \| `api_live`. |
| P6 | **로그인 불필요 (catalog)** — anon RPC + anon invoke catalog-resolve (rate-limit later). Stack 저장만 auth. |

---

## 3. Architecture

```mermaid
sequenceDiagram
  actor U as User
  participant App as Expo
  participant JSON as OfflineBundle
  participant RPC as match_products
  participant EF as catalog-resolve
  participant API as MFDS C005/C003
  participant DB as products

  U->>App: scan barcode
  App->>JSON: lookup byBarcode[digits]
  alt hit
    JSON-->>App: ProductMatch (offline_json)
  else miss
    App->>RPC: match_products(query_barcode)
    alt hit
      RPC-->>App: ProductMatch (db_rpc)
    else miss
      App->>EF: POST { barcode }
      EF->>DB: select by barcode
      alt already in DB (race)
        DB-->>EF: row
      else
        EF->>API: C005 BAR_CD=…
        API-->>EF: raw
        opt has report_no
          EF->>API: C003 enrich
        end
        EF->>DB: upsert products + claims/ingredients
      end
      EF-->>App: ProductMatch (api_live) or not_found
    end
  end
  App->>U: confirm / detail
```

### Release-time export

```text
CI / release engineer
  → scripts/export-catalog-bundle.ts
  → SELECT active searchable products (+ claims/ingredients slim)
  → write:
       apps/mobile/assets/catalog/products.bundle.json
       scripts/fixtures/products.normalized.json  (optional sync)
  → app store build ships new JSON
```

---

## 4. Offline bundle format

Path: `apps/mobile/assets/catalog/products.bundle.json`

```json
{
  "version": 2,
  "generatedAt": "2026-08-04T00:00:00.000Z",
  "source": "export-from-db-full|export-from-fixtures-full",
  "policy": "full_catalog",
  "count": 101,
  "byBarcode": { "898220013302": "d326e100-…" },
  "byReportNo": { "20140010001": ["…"] },
  "products": {
    "d326e100-…": {
      "product_id": "…",
      "name": "…",
      "brand_name": "…",
      "manufacturer_name": "…",
      "barcode": "898220013302",
      "report_no": null,
      "daily_dose_text": "…",
      "how_to_take_text": "…",
      "timing_text": "…",
      "min_interval_hours": 12,
      "form": "softgel",
      "image_url": null,
      "data_completeness": 75,
      "claims": [{ "claim_text": "…", "claim_code": null, "source_system": "mfds_catalog" }],
      "ingredients": [{ "name": "…", "amount_text": "…", "amount_value": null, "amount_unit": null, "is_primary": true }]
    }
  }
}
```

- **Index O(1)** by digits-only barcode (`normalizeBarcode` 동일 규칙); report_no 보조 인덱스.
- **용량 예산 없음** — 전량 덤프 허용. Trust issues는 실시간성 때문에 번들 제외(상세 RPC).

---

## 5. Client cascade

Module: `apps/mobile/src/features/scan-barcode/resolve-product.ts`

```ts
resolveBarcode(raw): Promise<ResolveResult>
// ResolveResult = {
//   barcode, matches: ProductMatch[],
//   source: 'offline_json' | 'db_rpc' | 'api_live' | 'miss'
// }
```

Order (hard):

1. `offlineLookup(barcode)` — sync from bundled JSON  
2. `matchProducts({ queryBarcode })` — RPC  
3. `catalogResolveLive(barcode)` — Edge Function  
4. `miss` → existing miss UI + pending CTA  

`useMatchBarcode` calls `resolveBarcode` instead of RPC-only.

---

## 6. Edge: `catalog-resolve`

Path: `supabase/functions/catalog-resolve/`

| Input | `{ "barcode": "898220013302" }` |
| Auth | `apikey` + optional user JWT (anon OK) |
| Secrets | `FOODSAFETYKOREA_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |

Steps:

1. `normalize_barcode` digits-only; reject empty / too short  
2. Service-role SELECT `products` WHERE barcode = $1 AND is_active  
3. If hit → return match row (`source: db_race`)  
4. If `FF_LIVE_MFDS_CATALOG` / key missing → `{ found: false, reason: 'api_disabled' }`  
5. Call **C005** `BAR_CD={barcode}` (primary barcode map)  
6. Optional **C003** by `PRDLST_REPORT_NO` for dose/claims  
7. Normalize → merge upsert (same as catalog-sync / seed)  
8. Return `ProductMatch` + `source: api_live`  
9. Log `ingest_runs` job_name=`catalog-resolve` (per-call or sampled)

**Rate limit (Phase 1.1):** per IP / per uid via Edge or `rpc_rate_buckets` equivalent. MVP: soft max 30/min/IP.

**Overseas UPC:** C005 miss → **Open Food Facts** (barcode exact) → if miss/thin → **NIH DSLD** (name/brand search + `upcSku` digits match) → merge → **L0/L1 Korean localize** → upsert + attribution + `data_sources`.

| Provider | Role |
|----------|------|
| `open_food_facts` | Fast barcode hit, images (may be stub) |
| `nih_dsld` | US official labels: ingredients, serving, suggested use (CC0) |
| both | `provider: nih_dsld+open_food_facts` when merged |

Skill: `.claude/skills/nih-dsld-api/`, `.claude/skills/openfoodfacts-api/`.

**Korean display (Korea-first):** overseas rows go through server-side localization before write. See [design-catalog-ko-localization.md](./design-catalog-ko-localization.md). Client does not translate catalog fields.

---

## 7. Export process (app update)

Script: `scripts/export-catalog-bundle.ts`

```bash
# From fixtures (no DB) — local/dev
pnpm catalog:export:fixtures

# From remote DB (service role) — release
pnpm catalog:export --from-db
```

| Flag | Behavior |
|------|----------|
| `--from-fixtures` | Build bundle from `scripts/fixtures/products.normalized.json` |
| `--from-db` | `SUPABASE_URL` + `SERVICE_ROLE` SELECT → bundle |
| `--out PATH` | Default: `apps/mobile/assets/catalog/products.bundle.json` |
| `--sync-fixtures` | Also rewrite `scripts/fixtures/products.normalized.json` |

**When to run:**

1. Pre-release checklist  
2. After large catalog-sync  
3. CI optional job on main (artifact)  

**Do not** call export from the phone at runtime (bundle is build-time).

---

## 8. File map

| Path | Role |
|------|------|
| `docs/design-catalog-resolve-cascade.md` | This design |
| `apps/mobile/assets/catalog/products.bundle.json` | Shipped offline pack |
| `apps/mobile/src/entities/product/offline-catalog.ts` | Load + barcode index |
| `apps/mobile/src/features/scan-barcode/resolve-product.ts` | Cascade |
| `apps/mobile/src/entities/product/catalog-resolve-api.ts` | Edge invoke |
| `supabase/functions/catalog-resolve/` | API → DB |
| `scripts/export-catalog-bundle.ts` | DB/fixtures → JSON |
| `scripts/build-offline-bundle-from-fixtures.ts` | thin helper (or same script) |

---

## 9. Flags

| Key | Default | Meaning |
|-----|---------|---------|
| `ff_anon_search` | true | Catalog without login |
| `ff_catalog_live_resolve` | true (client default) | Allow step 3 Edge call |
| Edge `FF_LIVE_MFDS_CATALOG` | false until Phase0 counsel | Real C005/C003 |

Client: if live resolve OFF, step 3 skipped → miss UI.

---

## 10. Acceptance (Phase 1)

- [ ] Barcode in bundle → hit without network (claims/ingredients offline)  
- [ ] Barcode only in DB → RPC hit, source `db_rpc`  
- [ ] Barcode neither, live flag on + API key → Edge upsert + subsequent RPC hit  
- [ ] `pnpm catalog:export` / `:fixtures` regenerates **full** mobile bundle  
- [ ] Scan path still exclusive barcode (no fuzzy fall-through)  
- [ ] No size budget / top-N filter on export  

---

## 11. Out of scope (later)

- Full-text offline search on JSON  
- Background periodic re-export push to OTA  
- Client-side MFDS key  
- Offline Trust issues snapshot  
- Bundle compression / SQLite (optional optimisations only — not required)  


---

## 12. Relation to existing design

Extends `docs/design.md` Feature 1 step 1 and wiki [[카탈로그-매칭]]:

```text
barcode path := offline_json → match_products → catalog-resolve → miss
```

Does not change stack/intake auth model.
