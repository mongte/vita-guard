# Phase 0 — MFDS / 식품안전나라 감사 (Track B gate)

| Field | Value |
|-------|-------|
| **Status** | Draft — fixtures + methodology only; **not** a live MFDS dump |
| **Date** | 2026-08-03 |
| **Supabase** | `fxmxhcyfkokagplitdgi` |
| **Scope** | Terms checklist, field map, stable IDs, issue join keys, `report_no` cardinality, rate limits, Trust coverage metrics, exit criteria |
| **Related** | wiki [[Phase0-MFDS]] · [[키-결정-KD]] KD23–25 · KD31 · G2/G5 |
| **Fixtures** | `scripts/fixtures/` (synthetic / masked shapes for adapter + seed scripts) |
| **Counsel** | `docs/phase0-counsel-checklist.md` |

> **Hard rule:** This document does **not** claim that a live 식품안전나라 / 공공데이터포털 dump was completed. All coverage % numbers below are **hypothesis / needs live verification** unless marked otherwise. Live seed and Trust marketing copy changes must wait for Phase 0 exit + counsel sign-off.

---

## 1. Terms checklist (counsel-owned)

Commercial app DB cache of public regulatory data is a **legal**, not engineering, call. Engineering records the technical map; counsel owns yes/no on redistributable fields.

| # | Question | Owner | Status | Notes for counsel |
|---|----------|-------|--------|-------------------|
| T1 | 공공데이터포털 / 식품안전나라 OpenAPI **이용약관** — 상용 앱에서 호출·캐시 허용 여부 | Counsel | **Open** | Identify exact API product name(s) and ToS URL/version at sign-off |
| T2 | **Rate limit / 일일 호출 한도** 및 초과 시 제재 | Counsel + Eng | **Open** | Eng records observed headers; counsel confirms commercial use |
| T3 | **출처 표기** 의무 (앱 UI / 스토어 / 법적 고지) | Counsel | **Open** | Align with fixed 면책 + Trust source_url |
| T4 | 제품 필드 **재배포·DB 저장** 허용 범위 (이름, 제조사, 신고번호, 기능성, 섭취량, 바코드 등) | Counsel | **Open** | RPC-exposed fields = subset of stored fields |
| T5 | **raw_payload** 90일 보관 vs 약관 “ indiskriminate 재배포” 리스크 | Counsel | **Open** | Design default: store raw server-side only, never RPC-expose, 90d TTL |
| T6 | 회수·판매중지·부적합 **공표 전문 요약** 재게시 가능 여부 | Counsel | **Open** | Prefer title + summary + official `source_url`; avoid full body mirror if restricted |
| T7 | 스크래핑 금지 여부 (OpenAPI only vs HTML) | Counsel + Eng | **Open** | MVP adapters = OpenAPI / documented feeds only |
| T8 | 개인정보 해당 여부 (공표 내 연락처·담당자 등) — 저장 금지 필드 | Counsel | **Open** | Strip PII from raw before persist |
| T9 | 해외 리전 Supabase (`fxmxhcyfkokagplitdgi`) 와 **PIPA** 국외이전 고지 필요성 | Counsel | **Open** | Confirm project region in dashboard |
| T10 | 스토어 카피 “공표 모니터링 + 가능 매칭 안내” 가 약관·광고 규제에 적합한지 | Counsel + PO | **Open** | KD31 narrow copy is product default; counsel confirms |

**Engineering stance until counsel closes T1/T4:**  
- No production live seed.  
- Fixtures + Track A UI on synthetic data only.  
- Do **not** market “모든 회수 즉시 알림”.

---

## 2. Field map (source → schema)

Adapters live under `supabase/functions/_shared/adapters/*`. Source field names below are **MFDS-ish / 식품안전나라 catalog-shaped labels** used by fixtures. Live audit must replace with exact OpenAPI response keys and mark missing fields.

### 2.1 Catalog (`mfds_catalog` → products / claims / ingredients)

| Source field (examples) | Target column / table | Required? | Fallback |
|-------------------------|----------------------|-----------|----------|
| 품목명 / PRDLST_NM | `products.name` | Yes | Skip row if empty |
| 업소명 / BSSH_NM | `products.manufacturer_name` | Prefer | Also map to brand when brand missing |
| 브랜드 / 판매사 | `products.brand_name` | No | Leave null; UI shows manufacturer |
| 품목제조신고번호 / PRDLST_REPORT_NO | `products.report_no` | Prefer | Null OK; hurts Confirmed Trust |
| 바코드 / 유통바코드 | `products.barcode` via `normalize_barcode` | No | P1 barcode_map may fill later |
| 제형 / 성상 | `products.form` | No | Null |
| 1일 섭취량 | `products.daily_dose_text` | Prefer | Null → lower `data_completeness` |
| 섭취방법 | `products.how_to_take_text` | Prefer | Null |
| 섭취 시 주의 / 시점 문구 | `products.timing_text` | No | Free-form fallback |
| 복용 간격 (파싱 가능 시) | `products.min_interval_hours` | No | Parse “N시간 간격” → numeric; raw stays in `timing_text` |
| 기능성 내용 / 기능성 | `product_claims.claim_text` (+ optional `claim_code`) | Prefer | Free-text blob → single claim row |
| 기능성 원료 / 주원료 | `ingredients` + `product_ingredients` | Prefer | Unparseable → empty ingredients, completeness ↓ |
| 기능성 원료 함량 | `product_ingredients.amount_*` | No | `amount_text` if unparsed |
| 원천 레코드 ID | `product_source_links.external_key` | Yes | See §3 |
| Full JSON | `product_source_links.raw_payload` | Yes (server) | 90d expiry; **not** RPC-exposed |

**Claims / ingredients authority (design normative):** only `mfds_catalog` is claims-authoritative (wipe-and-replace). Lower-priority sources must not delete MFDS claims.

**Free-text only blob strategy:** Prefer split claims vs ingredients. If impossible → one `product_claims` row with full text, empty ingredients. Completeness is **lower than fully structured rows** under the heuristic below; it may still be mid-range if `report_no` / claims / name+mfr are present. Fixture `free_text_blob` omits `report_no` and structured dose fields so completeness lands at **40** (name+mfr + single claim only).

**`data_completeness` heuristic (fixture methodology):**

| Points | Condition |
|--------|-----------|
| +25 | name + manufacturer |
| +20 | report_no |
| +15 | ≥1 claim |
| +15 | ≥1 primary ingredient |
| +10 | daily_dose_text |
| +10 | how_to_take_text or timing_text |
| +5 | barcode |

Cap 100. `is_searchable` default true when name present and completeness ≥30.

### 2.2 Issues (`mfds_issues` → issues)

| Source field (examples) | Target | Notes |
|-------------------------|--------|-------|
| 공표 제목 | `issues.title` | Required |
| 요약 / 사유 | `issues.summary` | Prefer short; full text in body if allowed |
| 본문 | `issues.body` | Optional; counsel may restrict storage |
| 유형 (회수/판매중지/부적합) | `issues.issue_type` enum | Map: recall / sales_ban / non_compliance / other |
| 공표일 | `issues.published_at` | Prefer |
| 공식 URL | `issues.source_url` | Required for Possible UI copy |
| 공표 식별자 | `issues.external_key` | Unique with `source_system` |
| 품목제조신고번호 | join key → products | Confirmed path |
| 바코드 | join key | Rare on issues |
| 제품명 + 제조사 | join key | Possible path (`name_brand`) |
| Full JSON | `issues.raw_payload` | 90d; not RPC-exposed |

---

## 3. Stable external ID strategy

| Entity | Identity | Strategy |
|--------|----------|----------|
| Internal product | UUID `products.id` | Always internal; never use upstream as PK |
| Catalog source link | `(source_system, external_key)` unique | `source_system = 'mfds_catalog'` |
| Issue | `(source_system, external_key)` unique | `source_system = 'mfds_issues'` |

### 3.1 Catalog `external_key`

`(source_system, external_key)` must be **unique**. Because `report_no` is **non-unique** across product rows (§5), bare `report_no` is **not** a safe default identity when the same 신고번호 appears on multiple pack sizes / barcodes.

**Priority (normative):**

1. **Stable API primary key** if the feed documents one and it is stable across pagination refreshes.  
2. Else if `report_no` is present **and** uniqueness within the ingest batch/source is assured for that row → `external_key = report_no`.  
3. Else if `report_no` present but **not** unique (or uniqueness unknown) → composite with a pack discriminator, e.g.  
   `report_no || ':' || barcode_norm` (fixtures: `20140010001:8801234567001`). Prefer form/pack id from API when barcode is null.  
4. Else →  
   `comp:` + first 32 hex of  
   `sha256( lower(trim(name)) || '|' || lower(trim(manufacturer_name||'')) || '|' || barcode_norm )`.

**Not identity:** non-unique `report_no` remains a **secondary merge lookup** (§3.3) and the Confirmed issue join key — it must not double as `external_key` when 1 report_no → N products.

**Content hash (separate):** `products.content_hash` = SHA-256 of ingest-owned fields only (see design § content_hash). Used for change detection, **not** identity.

### 3.2 Issue `external_key`

**Preferred:** official notice ID / 공고번호 from feed.

**Fallback:**

```text
external_key = notice_id
  if present
  else sha256( published_at_date || '|' || title || '|' || report_no||'' )
     first 32 hex, prefix "comp:"
```

### 3.3 Merge lookup order (products)

1. `product_source_links (source_system, external_key)`  
2. else `barcode` (preferred so pack variants stay distinct)  
3. else `report_no` (may match **multiple** products — see §5; only merge when barcodes do not conflict)  
4. else create new product  

Always upsert source link (including product-body noop).

---

## 4. Issue join keys & link policy

Aligned with KD23 / KD25.

| Priority | `link_method` | Keys used | Confidence | Trust tier | Auto-push |
|----------|---------------|-----------|------------|------------|-----------|
| 1 | `exact_report_no` | issue.report_no = product.report_no | 0.95 | **confirmed** | Yes if watch on |
| 2 | `exact_barcode` | normalize barcode match | 0.99 | **confirmed** | Yes if watch on |
| 3 | `name_brand` | name sim ≥ 0.80 **and** manufacturer_matched | 0.50–0.85 | **possible** | **Never** |
| 4 | `llm` | assist only | model | hidden / ops | No |
| 5 | `manual` | ops script | 1.0 fixed | **confirmed** | Yes |

**Unlinked:** no product_issue_links row (or ops-only below thresholds). Still store the issue for catalog/search later and ops queue.

**Join key extraction from issue payload (adapter):**

| Field on issue record (normalized fixture) | Purpose |
|--------------------------------------------|---------|
| `product_report_no` | Confirmed exact_report_no |
| `product_barcode` | Confirmed exact_barcode |
| `product_name` | name_brand candidate |
| `manufacturer_name` | manufacturer_matched |

---

## 5. `report_no` cardinality notes

| Question | Phase 0 decision (default until live proves otherwise) |
|----------|--------------------------------------------------------|
| Is `report_no` unique per product? | **No — non-unique index only** (`products_report_no_idx`) |
| Can 1 report_no map to N product rows? | **Yes** — e.g. same 신고번호, different barcodes / pack sizes / re-imports / data quality duplicates |
| Can 1 issue report_no link to N products? | **Yes** — Confirmed links fan-out to all products with that `report_no` |
| UNIQUE constraint? | **Do not add** until live audit shows 1:1 with high confidence |
| Multi-product Confirmed push? | Enqueue per `(user, issue, product)` for each stacked product with matching report_no |

**Fixture cases covering cardinality / merge:**

- `report_no` shared by two products (different barcodes, **distinct** `external_key` = `report_no:barcode`) — both Confirmed-linked to one recall  
- Product with null `report_no` — only Possible or unlinked  
- **Barcode collide (dual source):** same barcode, two `external_key`s (`mfds_catalog` + `barcode_map`) → **one** `products.id` with two `product_source_links` rows (`scripts/fixtures/product_source_links.json` tags `barcode_collide_*`). Unique barcode index forbids a second product row; lower-priority source must not wipe MFDS claims.

---

## 6. Rate limit & volume estimates

> **hypothesis / needs live verification** — numbers are planning envelopes for adapter backoff and `ingest_runs` SLOs, not measured quotas.

### 6.1 Upstream (MFDS / 공공데이터포털)

| Parameter | Planning estimate | Implication |
|-----------|-------------------|-------------|
| Catalog page size | 100 rows / request (typical open API) | Cursor/page loop |
| Catalog full volume | **10k–50k+** 건강기능식품 rows | Nightly full + daytime incremental if API supports |
| Catalog QPS polite | **1–2 req/s**, burst ≤5 | `min_interval_ms` ~500–1000 |
| Issues volume | **hundreds–low thousands** active history | 6h incremental enough |
| Issues QPS | **1 req/s** | Low urgency vs catalog |
| Daily budget (shared key) | Treat as **10k–100k calls/day** unknown | Prefer single service key in Vault; one worker |
| Retry | 429/5xx → exponential backoff, max 5; mark `ingest_runs` partial | Never tight loop |

### 6.2 App-side (already in design; not MFDS)

| RPC | Limit |
|-----|-------|
| `match_products` | 60 / user / rolling hour |
| `get_product_detail` | 120 / user / rolling hour |

`ff_anon_search = false` — no anon catalog scrape via RPC.

### 6.3 Sync cadence (MVP)

| Job | Cadence | Notes |
|-----|---------|-------|
| `catalog-sync` | daily (or weekly full + daily delta) | After Phase 0 exit |
| `issues-sync` | every 6h | Confirmed push path |
| `issue-push` | every 15m | Outbox drain |

---

## 7. Trust coverage metrics (sample N ≥ 50)

### 7.1 Methodology (normative for live audit)

1. Pull **N ≥ 50** distinct active/recent issues from `mfds_issues` feed (or fixture stand-in).  
2. Run linker against current catalog snapshot (or fixture products).  
3. Classify each issue into **exactly one** bucket (priority order):  
   - **Confirmed-linkable:** ≥1 product via `exact_report_no` or `exact_barcode` (or would be with current keys)  
   - **Possible-only:** no Confirmed, but ≥1 `name_brand` with sim ≥ 0.80 **and** manufacturer match  
   - **Unlinked:** neither  
4. Report % of issues in each bucket (not % of product links).  
5. Secondary: **mean products linked per Confirmed issue** (fan-out) =  
   `(count of Confirmed product_issue_links) / (count of issues with ≥1 Confirmed link)`.

### 7.2 Hypothesis table (fixture-based stand-in)

> **hypothesis / needs live verification**  
> Source of numbers: `scripts/fixtures/` synthetic set (`meta.coverage_hypothesis`), **not** live MFDS.  
> User-facing buckets only: Confirmed / Possible (name_brand≥0.80 + manufacturer_matched) / Unlinked. Ops-only links (`manufacturer_matched=false` or sim &lt; 0.80) count as **Unlinked** for coverage %.

| Metric | Fixture sample (N=56 issues) | Live target |
|--------|------------------------------|-------------|
| % Confirmed-linkable | **14.3%** (8 / 56) | Measure on live N≥50 |
| % Possible-only | **33.9%** (19 / 56) | Measure |
| % Unlinked | **51.8%** (29 / 56) | Measure |
| Mean products / Confirmed issue (fan-out) | **1.125** (9 Confirmed links / 8 issues) | Measure |
| Confirmed &lt; 20%? | **Yes** (14.3% &lt; 20%) | If yes → KD31 narrow store copy **mandatory** (already default) |
| Possible UI required? | **Yes** (KD25) — silent Confirmed-empty forbidden | Ship Possible |

### 7.3 Product / marketing implications (KD31)

Regardless of live %, launch copy stays **narrow**:

| Allowed | Forbidden |
|---------|-----------|
| “식약처 등 **공표 모니터링** + **가능 매칭 안내**” | “모든 회수·판매중지 **즉시** 알림” |
| Confirmed only remote push when watch on | Possible remote push |
| In-app Possible: “미확인 가능 매칭 — 공식 공표를 확인하세요” | Clinical / “복용 중지” command tone |

**Rule:** If live Confirmed coverage **&lt; 20%** of sample, do **not** pivot marketing to push-centric language; Possible UI remains **ship-blocker**. Coverage &lt;20% is already the fixture hypothesis → **exit before live seed & Trust marketing that overclaims**.

---

## 8. Exit criteria (Phase 0 gate)

| # | Criterion | This PR | Live close-out |
|---|-----------|---------|----------------|
| E1 | Field map agreed eng ↔ product | **Yes** (§2) | Update with exact API keys |
| E2 | Adapter ≥ **100** normalized product rows in fixtures | **Yes** (`products.normalized.json`) | Live adapter unit tests same shape |
| E3 | Claims + ingredients present in seed fixtures | **Yes** | Live mapping verified |
| E4 | Terms do not block storing RPC-exposed fields | **Counsel open** | **Block production seed** until closed |
| E5 | Issue join strategy selected | **Yes** (§4) | Validate key presence rates live |
| E6 | `report_no` cardinality decision | **non-unique + multi-link** (§5) | Revisit if live is 1:1 |
| E7 | Rate limit / volume notes recorded | **Yes** (§6, hypothesis) | Replace with measured |
| E8 | Coverage % recorded for N≥50 | **Yes** (§7, hypothesis) | Re-run on live |
| E9 | Confirmed &lt;20% → narrow store copy (KD31) | **Applied as default** | Reconfirm after live metrics |
| E10 | Sample raw payloads (masked) committed | **Yes** (`raw_*.json`) | Optional refresh |

**Production catalog seed & Trust marketing that implies high Confirmed coverage: EXIT NOT CLEARED until E4 + live E7/E8.**

---

## 9. Fixture inventory

| Path | Purpose |
|------|---------|
| `scripts/fixtures/products.normalized.json` | ≥100 `NormalizedProduct`-shaped rows + claims/ingredients |
| `scripts/fixtures/issues.normalized.json` | ≥50 issues with join keys for coverage methodology |
| `scripts/fixtures/product_issue_links.json` | confirmed / possible / ops_only samples; unlinked IDs listed |
| `scripts/fixtures/product_source_links.json` | Dual-source barcode collide + shared-report source keys |
| `scripts/fixtures/raw_mfds_catalog_samples.json` | Masked catalog-shaped raw payloads (adapter input samples) |
| `scripts/fixtures/raw_mfds_issue_samples.json` | Masked issue-shaped raw payloads |
| `scripts/fixtures/meta.json` | Fixture version, counts, coverage_hypothesis (incl. fan-out) |

**Special tags (non-exhaustive):** `report_no_shared_*`, `free_text_blob`, `no_report_no`, `barcode_confirmed`, `claims_authority_mfds`, `barcode_collide_*`, `possible_near_match_*`, `ops_name_no_mfr`, `ops_low_sim`.

**Not included:** live API keys, unmasked personal data, production dumps.

---

## 10. Explicit non-claims

- No live MFDS / 식품안전나라 dump was executed for this PR.  
- Coverage % is **synthetic methodology validation**, not market truth.  
- Counsel terms items T1–T10 remain open.  
- Track A may proceed on fixtures; Track B live adapters after Phase 0 exit.
