# Environment & license

## URLs

| | |
|--|--|
| API base | `https://api.ods.od.nih.gov/dsld` |
| Swagger UI | `https://api.ods.od.nih.gov/dsld/v9/` |
| DSLD web | `https://dsld.od.nih.gov/` |

## Auth

None for public read.

## License

CC0 1.0 Public Domain Dedication (stated on API UI).  
Still attribute in UI for transparency:

> NIH DSLD (https://dsld.od.nih.gov/) — US dietary supplement labels

## Rate / etiquette

No published hard limit; use modest concurrency (e.g. ≤5 req/s), cache labels by id.
Do not bulk-scrape entire index via search loops — contact NIH/ODS for bulk if needed.
