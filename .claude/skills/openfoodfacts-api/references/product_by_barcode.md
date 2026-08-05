# Product by barcode (스캔 핵심)

## Endpoints

### v2 (널리 사용, deprecated but OK for MVP)

```http
GET /api/v2/product/{barcode}.json
GET /api/v2/product/{barcode}.json?fields=product_name,brands,quantity,ingredients_text,image_url,countries_tags,nutriments
```

Full URL:

```text
https://world.openfoodfacts.org/api/v2/product/898440001165.json
https://world.openfoodfacts.org/api/v2/product/898440001165.json?fields=product_name,brands,quantity,countries
```

### v3 (신규 권장)

```http
GET /api/v3/product/{barcode}
GET /api/v3.6/product/{barcode}
```

Staging:

```text
https://world.openfoodfacts.net/api/v2/product/3017624010701.json
# + Authorization: Basic off:off
```

## Path notes

- `{barcode}`: digits; leading zeros optional (`898440001165` vs `0898440001165`)
- Optional slug after code ignored for lookup in some routes
- Rate: **15 req/min** product reads

## Response (v2)

```json
{
  "code": "0898440001165",
  "status": 1,
  "status_verbose": "product found",
  "product": {
    "product_name": "CoQ10",
    "brands": "Quinolone",
    "quantity": "100mg 120",
    "ingredients_text": "...",
    "countries": "United States",
    "image_url": "https://images.openfoodfacts.org/..."
  }
}
```

| Field | Meaning |
|-------|---------|
| `status` | **1** = found, **0** = not found |
| `code` | Canonical barcode in OFF |
| `product` | Present when found |

## Useful `fields` (query param)

Comma-separated. Smaller payload = faster mobile.

| Field | Vita Guard |
|-------|------------|
| `product_name` | products.name |
| `product_name_en` | name fallback |
| `generic_name` | name fallback |
| `brands` | brand_name |
| `quantity` | form / dose hint |
| `serving_size` | daily_dose hint |
| `ingredients_text` | ingredients parse (weak) |
| `image_url` / `image_front_url` | image_url |
| `countries` / `countries_tags` | meta |
| `nutriments` | 참고 only |
| `categories_tags` | category |
| `labels_tags` | meta |
| `code` | barcode |

```text
?fields=product_name,brands,quantity,serving_size,ingredients_text,image_url,countries,code
```

## Blame (who edited)

```text
?blame=1
```

## Status handling (agent)

```text
if status == 1 and product:
  → normalize → source_system open_food_facts
elif status == 0:
  → miss (try zero-pad / strip leading zeros once)
else:
  → error / retry
```

## Examples (curl)

```bash
UA="VitaGuard/0.1 (dev@example.com)"

# hit example (overseas)
curl -sS -A "$UA" \
  "https://world.openfoodfacts.org/api/v2/product/898440001165.json?fields=product_name,brands,quantity,countries"

# classic food
curl -sS -A "$UA" \
  "https://world.openfoodfacts.org/api/v2/product/3017624010701.json?fields=product_name,nutrition_grades"
```

## Docs

- Tutorial: https://openfoodfacts.github.io/openfoodfacts-server/api/tutorial-off-api/
- OpenAPI v2 get product: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v2/
