# search-filter

```text
GET /v9/search-filter?q={query}&size={n}&from={offset}&status={0|1|2}&sort_by=...&sort_order=...
```

## Required
| Param | Description |
|-------|-------------|
| `q` | Query across label fields. Quotes for exact multi-token. `*` term-less |

## Optional
| Param | Description |
|-------|-------------|
| `size` | Page size (default server-side) |
| `from` | Offset |
| `sort_by` | `_score`, `entryDate`, `fullName.keyword` |
| `sort_order` | asc/desc |
| `status` | **2=all**, **1=on market**, **0=off market** |
| `date_start` / `date_end` | Entry year YYYY |
| `product_name` | Comma-separated name tokens |
| `product_type` | Langual codes e.g. `a1302` vitamin, `a1309` non-nutrient |
| `ingredient_name` | Ingredient filter |
| `brand` | Brand filter (if supported in UI) |

## Response

```json
{
  "hits": [
    {
      "_id": "36433",
      "_score": 48.7,
      "_source": {
        "fullName": "Brewer's Yeast",
        "brandName": "NOW",
        "offMarket": 1,
        "physicalState": { "langualCodeDescription": "Tablet or Pill" },
        "allIngredients": [ ... ],
        "netContents": [ { "display": "200 Tablet(s)" } ],
        "productType": { "langualCodeDescription": "Non-Nutrient/Non-Botanical" }
      }
    }
  ],
  "stats": { "count": 5, "pct": 0.01 }
}
```

**Note:** Search hits often **omit `upcSku`**. Call `GET /v9/label/{_id}` to get UPC and full serving/ingredient rows.

## UPC search pitfall

`q=733739024107` → often `hits: []`  
Stored form may be spaced: `7 33739 02410 7`. Prefer name search + label UPC match.
