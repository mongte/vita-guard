# DSLD API endpoints

Base: `https://api.ods.od.nih.gov/dsld`

| Method | Path | Nickname | Notes |
|--------|------|----------|-------|
| GET | `/version` | getVersion | API/index version |
| GET | `/v9/search-filter` | searchFilter | Primary search |
| GET | `/v9/search-filter-histogram` | searchFilterHistogram | Facets |
| GET | `/v9/label/{id}` | getLabel | Full label JSON |
| GET | `/v9/browse-products` | browseProducts | Requires params (see browse.md) |
| GET | `/v9/browse-brands` | browseBrands | Requires params |
| GET | `/v9/brand-products` | brandProducts | By brand |
| GET | `/v9/ingredient-groups` | browseIngredientGroups | Ingredient taxonomy |

Swagger UI: `https://api.ods.od.nih.gov/dsld/v9/`  
License note on UI: Creative Commons CC0 1.0.
