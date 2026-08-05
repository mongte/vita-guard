# Taxonomy, suggestions, attribute groups

## Partial taxonomy (v2)

```http
GET /api/v2/taxonomy
```

Params:

| Param | Example |
|-------|---------|
| `tagtype` | `categories`, `labels`, `ingredients`, … |
| `tags` | `en:organic,en:fair-trade` |
| `fields` | `name,description,children,parents,wikidata` |
| `include_children` | `1` |
| `include_parents` | `1` |
| `lc` | `en,ko` |
| `cc` | country context `kr` |

```text
https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=labels&tags=en:organic&fields=name,children&lc=en
```

## Taxonomy suggestions (v3)

```http
GET /api/v3/taxonomy_suggestions
```

```text
https://world.openfoodfacts.org/api/v3/taxonomy_suggestions?tagtype=categories&string=organic
https://world.openfoodfacts.org/api/v3/taxonomy_suggestions?tagtype=labels&lc=fr&string=f&get_synonyms=1
https://world.openfoodfacts.org/api/v3/taxonomy_suggestions?tagtype=packaging_materials&shape=box
```

## Legacy suggest.pl

```text
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=brands&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=categories&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=ingredients&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=labels&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=countries&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=allergens&term=f
https://world.openfoodfacts.org/cgi/suggest.pl?tagtype=additives&term=f
```

Also: `emb_codes`, `packaging_shapes`, `packaging_materials`, `languages`, `stores`, `traces`, `origins`, `states`, `nutrients`, `minerals`, …

## Attribute groups (v3)

```http
GET /api/v3/attribute_groups
```

Preferences / Nutri-Score style attributes for clients.

## Search-a-licious suggestions

Modern alternative for brands/categories used values: https://search.openfoodfacts.org/docs

## Vita Guard

Taxonomy APIs are **not** on the barcode scan hot path. Use for admin enrichment or future OCR assist only.
