# Vita Guard mapping (DSLD → catalog)

## Cascade position (synergy with OFF)

```text
offline → DB → catalog-resolve:
  1. MFDS C005
  2. Open Food Facts (barcode exact)
  3. NIH DSLD:
       - search by OFF name/brand OR barcode digits
       - getLabel → match upcSku digits to scan
       - merge ingredients / dose / form (especially when OFF thin)
  4. miss
```

| Source | Best for |
|--------|----------|
| OFF | Barcode hit, image, global UPC presence |
| DSLD | US label depth: ingredients, serving, suggested use, UPC confirmation |

## source_system

```ts
source_system: 'nih_dsld'
external_key: `dsld:{labelId}`  // e.g. dsld:36433
```

### SOURCE_PRIORITY (suggested)

```ts
mfds_catalog: 100
barcode_map: 50
nih_dsld: 40        // US official labels — above sparse OFF
open_food_facts: 30
manual: 10
```

**Not** claims-authoritative for MFDS functional claims.  
US structure/function → `claim_code: structure_function_edu` or fold into `ingredient_edu` / product_type — **never** as Korean 기능성 표시.

## Field map

| DSLD | DB / NormalizedProduct |
|------|-------------------------|
| `upcSku` digits | `barcode` |
| `fullName` | `name` (then L1 KO localize) |
| `brandName` | `brand_name` / `manufacturer_name` |
| `servingSizes` + Suggested statement | `daily_dose_text` / `how_to_take_text` |
| `physicalState` | `form` (tablet/capsule/softgel map) |
| `ingredientRows[].name` (+ qty) | `ingredients` + amounts |
| `otheringredients` | secondary ingredients optional |
| `productType` | category / product_type claim |
| `statements` Suggested | how_to_take |
| `offMarket` | raw / completeness flag |
| `thumbnail` | `image_url` if no OFF image |

## contentHash

Stable: `id`, `fullName`, `brandName`, `upcSku`, `offMarket`, serving snapshot, ingredient names list.

## UI

- Badge: **NIH DSLD** (with OFF if both linked)
- Structure/function: “미국 라벨 참고 — 식약처 기능성 아님”
