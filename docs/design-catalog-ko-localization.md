# Design: Catalog Korean localization (overseas → ko)

**Status:** approved Phase 0 → implement Phase 1 (2026-08-05)  
**Goal:** Korea-first 출시에서 해외(OFF 등) 제품 카드를 **한국어로 표시**. UI i18n과 분리된 **카탈로그 콘텐츠 로컬라이즈**.

**Related:** [design-catalog-resolve-cascade.md](./design-catalog-resolve-cascade.md), KD14 (UI 한국어).

---

## 1. Problem

- 앱 UI는 `shared/i18n/ko.ts`로 한국어.
- MFDS 카탈로그는 원천이 한국어.
- Open Food Facts / 일부 fixture는 **영어**가 `products.name` 등에 그대로 저장되어 스캔·상세·확인 시트에 EN이 노출됨.
- 클라이언트 실시간 번역은 오프라인 번들·일관성·비용·검수에 불리.

---

## 2. Principles (T1–T8)

| ID | 결정 |
|----|------|
| T1 | 표시 언어 = **ko-KR 단일** (제품 필드 런타임 다국어 없음) |
| T2 | 번역은 **서버(ingest / catalog-resolve)** — 앱 실시간 번역 금지 |
| T3 | **원문 보존** (`name_original` + `raw_payload`) |
| T4 | **MFDS 행 번역 스킵** (`translation_status = native`) |
| T5 | **브랜드/고유명사 원문 유지** (+ 선택 한글 별칭 사전) |
| T6 | OFF에서 **식약처 기능성 claim 생성 금지** |
| T7 | 번역 결과는 **content_hash 비포함** (소스 필드만 해시) |
| T8 | ODbL attribution: UI `ko.ts` + DB claim 한국어 템플릿 가능 |

---

## 3. Where

```text
OFF/manual EN
  → catalog-resolve (normalize source fields)
  → localize-product L0→L1 (Phase1) → L2 LLM later
  → products (display KO + meta)
  → export-catalog-bundle (already-KO snapshot)
```

| 위치 | 역할 |
|------|------|
| `catalog-resolve` | live OFF hit 직후 L0/L1 |
| 배치 (Phase 2) | `translation_status=pending` backfill |
| **금지** | mobile detail 실시간 LLM, Metro 빌드 시 번역 |

---

## 4. How (layers)

| Layer | Method | Phase |
|-------|--------|-------|
| **L0** | OFF `product_name_ko` / `generic_name_ko` / `ingredients_text_ko` | 1 |
| **L1** | form 코드 유지 + UI 맵, 원료 glossary, dose/how_to 템플릿, ODbL KO 고정 문구 | 1 |
| **L2** | LLM 구조화 번역 (효능 추가 금지, timeout → pending) | 2 |
| **L3** | Ops manual | always |

Priority: `manual > llm > glossary > source_locale > raw EN`.

### Field policy

| Field | Action |
|-------|--------|
| `name` | KO display; original → `name_original` |
| `brand_name` | 원문 (glossary 별칭 optional) |
| dose / how_to / timing | 템플릿·glossary·LLM |
| `form` | stable code (`softgel`…); UI `ko.product.formLabel` |
| functional claims | OFF에서 생성 안 함 |
| attribution claim | 한국어 고정 템플릿 |
| ingredients | glossary 우선 |

---

## 5. Schema (MVP)

`products` columns:

```text
source_locale text null
display_locale text not null default 'ko'
name_original text null
translation_method text null
  -- source_locale | glossary | llm | manual | none | native
translation_status text not null default 'native'
  -- native | ok | pending | partial | failed
translated_at timestamptz null
```

`search_tsv` includes `name_original` so English scan/search still works after KO rename.

`get_product_detail` product object exposes `name_original`, `translation_status`, `translation_method` (no raw_payload).

---

## 6. Offline bundle

- Export packs **final display fields** (already KO).
- Optional card meta: `name_original`, `translation_status`.
- Export does **not** call LLM; fix fixtures / DB first.

---

## 7. UX

| Surface | Behavior |
|---------|----------|
| Name | `name` (KO) |
| Pending | chip “원문 표시 · 번역 예정” when `translation_status` in (pending, partial) |
| Original | optional line `name_original` |
| OFF claims section | “식약처 기능성 표시 없음 · 해외 라벨 참고” when only attribution / no MFDS claims |
| Form | map code → Korean label |

Client **does not translate**.

---

## 8. Implementation phases

### Phase 0 (this doc)
- [x] Principles + pipeline + schema sketch
- [x] Cross-link cascade design / wiki

### Phase 1 (no LLM — shippable) — implemented 2026-08-05
1. [x] Shared L0/L1 module + ingredient glossary (`_shared/i18n/*`)  
2. [x] Migration columns + search_tsv + get_product_detail  
3. [x] catalog-resolve: OFF ko fields + localize + KO attribution  
4. [x] Fixture / bundle EN → KO (UPC 898220013302)  
5. [x] Mobile: form labels, pending chip, OFF no-MFDS-claims copy  

**Deploy note:** re-deploy Edge `catalog-resolve` with `verify_jwt=false` after pull.

### Phase 1.1 — L1 glossary 강화 (LLM 없이 운영) — done
1. [x] `ingredient-glossary-ko.ts` 대폭 확장 (성분·제형·용량 표현)
2. [x] dose 템플릿 확장 (twice daily, serving size, suggested use, …)
3. [x] 단어 경계 적용 (false positive 방지)
4. [x] form 코드/UI 라벨 보강 (gummy, drop, …)

**현재 출시 경로:** L0 + L1 only. LLM 키 나중에.

### Phase 2 — LLM + backfill (코드 준비, 키 보류)
1. [x] `_shared/i18n/llm_localize.ts` — OpenAI-compatible, fail-open  
2. [x] `catalog-resolve` L2 when key present + pending/partial  
3. [x] `scripts/localize-catalog.ts` + `pnpm catalog:localize`  
4. [ ] Edge secret `CATALOG_LLM_API_KEY` — **later**

키 없으면 L2는 자동 스킵 (L1 결과 유지).

### Phase A/B/C lite — thin OFF records (2026-08-05)
- Thin re-enrich: `data_completeness < 60` 또는 brand 없으면 db hit 후에도 API 재조회
- Name heuristics: e.g. `Now Brewer's Yeast` → brand NOW Foods, 맥주효모 성분, product_type + ingredient_edu claims
- UI: thin banner, 제품 유형·원료 안내 섹션 (MFDS 기능성과 분리)
- Example UPC: `733739024107`

### Phase C — ingredient education KB
- Shared profiles: `supabase/functions/_shared/i18n/ingredient-profiles-ko.ts`
- Match aliases (EN/KO) → `product_type` + `ingredient_edu` claims on resolve
- Mobile fallback: `entities/product/ingredient-edu.ts` (offline / legacy rows)
- Disclaimer always; never MFDS functional claim

### Phase — NIH DSLD (US labels) + OFF synergy
- Skill: `.claude/skills/nih-dsld-api/`
- Cascade: C005 → OFF barcode → **DSLD** (name/brand search + `upcSku` digits)
- `source_system: nih_dsld` priority 40; merge with OFF when both hit
- UI badge: NIH DSLD · 미국 라벨
- Example UPC `733739024107` → DSLD serving/ingredients after thin OFF stub

### Phase 3
- Search tuning, glossary growth, ops tools, full ingredient_profiles table  

---

## 9. Non-goals

- App UI English locale switch  
- Client on-device LLM  
- Inventing MFDS efficacy from OFF marketing text  
- Full OFF dump pre-translation  

---

## 10. Success criteria (Korea launch)

- OFF resolve → product name readable in Korean when L0/L1 can decide; else pending chip + EN original  
- MFDS rows unchanged (`native`)  
- ODbL badge preserved  
- Offline bundle EN sample(s) localized or explicitly pending  

---

## 11. File map

| Path | Role |
|------|------|
| `docs/design-catalog-ko-localization.md` | This design |
| `supabase/functions/_shared/i18n/*` | L0/L1 + L2 LLM localize + glossary |
| `supabase/functions/catalog-resolve/` | Apply on OFF upsert |
| `supabase/migrations/*_product_localization.sql` | Columns + RPC |
| `scripts/localize-catalog.ts` | Pending/partial backfill |
| `scripts/fixtures/products.normalized.json` | KO display for EN samples |
| `apps/mobile/.../offline-catalog.ts` | Optional meta on cards |
| `apps/mobile/src/shared/i18n/ko.ts` | UX copy / form labels |
