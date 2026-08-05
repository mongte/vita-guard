# Vita Guard mapping (OFF → NormalizedProduct)

## Cascade position

```text
offline JSON → match_products (DB) → catalog-resolve:
  MFDS C005 → (miss) Open Food Facts product by barcode
  → (miss or thin) NIH DSLD label enrich (name/brand → upcSku match)
  → miss / pending
```

See also: `nih-dsld-api` skill (synergy).
UI: product detail shows ODbL badge when data_sources includes open_food_facts.

OFF is **fallback for overseas UPC**, not replacement for MFDS.

## source_system

Use:

```ts
source_system: 'open_food_facts'
```

Extend `SourceSystem` union + `SOURCE_PRIORITY` (suggested: below `barcode_map`, above or near `manual`).

```ts
// suggested priority (higher = more authority)
mfds_catalog: 100
barcode_map: 50
open_food_facts: 30
manual: 10
```

Claims/ingredients wipe-replace: **do not** treat OFF as claims-authoritative (MFDS only).

## Field map

| OFF `product` | NormalizedProduct / DB |
|---------------|------------------------|
| `code` | `barcode` (digits only via normalizeBarcode) |
| `product_name` \|\| `product_name_en` \|\| `generic_name` | `name` |
| `brands` (first segment if comma list) | `brandName` |
| `brands` / manufacturers tags | `manufacturerName` (weak) |
| `quantity` + `serving_size` | `dailyDoseText` / `form` hints |
| `ingredients_text` | ingredients[].name split (optional, low confidence) |
| `image_url` / `image_front_url` | `image_url` |
| `countries` | meta / raw only |
| `nutriments` | raw only — not medical advice |

## externalKey

```text
off:{code}
```

e.g. `off:898440001165`

## contentHash

Hash stable subset: `code`, `product_name`, `brands`, `quantity`, `ingredients_text`, `last_modified_t` if present.

## UI attribution (required)

Product detail when `source_system === open_food_facts`:

> Open Food Facts (https://world.openfoodfacts.org) — ODbL

## Edge catalog-resolve extension (design)

After C005 `api_not_found`:

1. `GET /api/v2/product/{barcode}.json?fields=...`  
2. If `status==1` → normalize → upsert products  
3. Return match `source: api_live` + meta `provider: open_food_facts`  
4. Still rate-limit OFF (15/min)

## Example: 898440001165

| | |
|--|--|
| C005 | not found |
| OFF | CoQ10 / Quinolone / US |
