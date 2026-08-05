# Bulk data export

When you need **more than a few hundred products**, do **not** hammer the product API.

## Official data page

https://world.openfoodfacts.org/data

## Formats (typical)

| Format | Use |
|--------|-----|
| **CSV** | tabular analytics |
| **JSONL** | line-delimited products (ETL) |
| Mongo dump / Parquet | large offline pipelines (see data page) |

Download links and mirrors are listed on the data page (change over time — always check live page).

## Guidance

1. Download daily/periodic dump  
2. Filter barcodes / countries of interest offline  
3. Upsert into Supabase via `seed-catalog` / adapter pattern  
4. Optionally re-export mobile `products.bundle.json`

## Images bulk

https://openfoodfacts.github.io/openfoodfacts-server/api/how-to-download-images/

## Licence

Same ODbL / DbCL / CC BY-SA — dumps are still open data with attribution + share-alike.

## Vita Guard

- Offline full-catalog policy: prefer dump → normalize → bundle  
- Live cascade stays **per-barcode GET** only  
