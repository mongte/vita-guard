# getLabel

```text
GET /v9/label/{id}
```

`id` = search hit `_id` (string digits).

## Important fields

| Field | Use |
|-------|-----|
| `id` | DSLD label id |
| `fullName` | Product name |
| `brandName` | Brand |
| `upcSku` | UPC/SKU with spaces — **normalize digits** for match |
| `netContents` | Pack size e.g. 200 Tablet(s) |
| `servingSizes` | min/max quantity, daily servings, unit |
| `servingsPerContainer` | optional |
| `physicalState.langualCodeDescription` | Tablet, Capsule, Softgel… |
| `productType.langualCodeDescription` | Vitamin, Botanical, … |
| `ingredientRows[]` | Supplement facts rows (name, quantity, unit, %DV) |
| `otheringredients` | Other ingredients list |
| `statements[]` | `{ type, notes }` — Suggested usage, precautions, … |
| `claims[]` | Langual claim categories (often structure/function codes) |
| `offMarket` | 0 on-market, 1 off-market |
| `thumbnail` / `pdf` | Media if present |
| `contacts` | Manufacturer contact (raw only) |

## Example upcSku

```text
"upcSku": "7 33739 02410 7"
→ digits "733739024107"
```

## Dose extraction

From `servingSizes[0]`:
- `minQuantity` / `maxQuantity` + `unit` → e.g. 3 Tablet(s)
- `minDailyServings` → times per day

From `statements` where `type` contains `Suggested` / `Recommended` / `Usage` / `Directions`:
- free-text suggested use (English)

## Ingredients extraction

Prefer `ingredientRows` for supplement facts (active).  
Skip pure calorie rows if needed for display primary ingredients.  
`otheringredients.ingredients` for excipients.
