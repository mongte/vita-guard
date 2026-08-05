# Images

## Licence

Product images: **CC BY-SA 3.0** — attribution + share-alike.  
May include third-party logos; fair use / quotation may apply.

## Read (from product JSON)

Fields on `product`:

| Field | Notes |
|-------|--------|
| `image_url` | generic |
| `image_front_url` | front pack |
| `image_front_small_url` | smaller |
| `image_ingredients_url` | ingredients photo |
| `image_nutrition_url` | nutrition label |
| `selected_images` | structured sizes (v2+) |

Base CDN often: `https://images.openfoodfacts.org/images/products/...`

## Upload (write, auth required)

Legacy / documented paths include:

```text
POST /cgi/product_image_upload.pl
```

v3.3+ structured:

```text
/api/v3.3/product/*/images
```

See OpenAPI v3 and tutorial:

- https://openfoodfacts.github.io/openfoodfacts-server/api/tutorial-uploading-photo-to-a-product/
- https://openfoodfacts.github.io/openfoodfacts-server/api/ref-v3/

Body typically: barcode `code`, image file, `imagefield` (`front`, `ingredients`, `nutrition`, …), user auth.

## Bulk download

Do not scrape image URLs at scale without following:

https://openfoodfacts.github.io/openfoodfacts-server/api/how-to-download-images/

## Vita Guard

- Prefer storing `image_url` string + **UI attribution**  
- Hotlink vs re-host: re-host triggers stronger licence obligations; hotlink still needs credit  
