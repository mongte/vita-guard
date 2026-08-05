# Write product (add / edit)

WRITE requires authentication. Read ops do not.

## Endpoint (legacy form, widely documented)

```http
POST /cgi/product_jqm2.pl
Content-Type: multipart/form-data  (or form body)
```

```text
https://world.openfoodfacts.org/cgi/product_jqm2.pl
```

Staging: `https://world.openfoodfacts.net/cgi/product_jqm2.pl` + separate account + Basic off:off

## Auth

| Param | Notes |
|-------|--------|
| `user_id` | **Username**, never email |
| `password` | account password |

Preferred: login API → session cookie (same IP; max ~10 sessions).

Optional app tracking:

| Param | Example |
|-------|---------|
| `app_name` | VitaGuard |
| `app_version` | 0.1 |
| `app_uuid` | salted per-user uuid |

## Required body

| Key | Description |
|-----|-------------|
| `code` | barcode |
| `user_id` / `password` | auth |
| …fields | product data to set |

## Common fields

| Key | Example |
|-----|---------|
| `product_name` | CoQ10 |
| `brands` | Quinolone |
| `categories` | Dietary supplements |
| `quantity` | 100mg 120 softgels |
| `nutriment_sodium` | 0.015 |
| `nutriment_sodium_unit` | g |
| `add_categories` | prefix `add_` to append |
| `add_labels` | |
| `add_brands` | |
| `nutrition_data_per` | `100g` or `serving` |
| `serving_size` | 38g |
| `no_nutrition_data` | `on` |

Prepared product nutrients: `nutriment_energy-kj_prepared` etc.

## curl example

```bash
curl -X POST "https://world.openfoodfacts.net/cgi/product_jqm2.pl" \
  -u off:off \
  -F user_id=YOUR_USER \
  -F password=YOUR_PASS \
  -F code=0180411000803 \
  -F categories="Orange Juice" \
  -F app_name=VitaGuard -F app_version=0.1
```

Success: `{ "status": 1, "status_verbose": "fields saved" }`

## Vita Guard policy

- **MVP cascade does not write** to OFF (read-only enrichment).  
- If write later: dedicated bot account + API usage form + never log passwords.

## Docs

- Tutorial write: https://openfoodfacts.github.io/openfoodfacts-server/api/tutorial-off-api/
- Cheatsheet add/edit: https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
