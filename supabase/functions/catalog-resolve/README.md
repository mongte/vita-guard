# catalog-resolve

Barcode live fill: **C005 → Open Food Facts**, then upsert `products`.

## Korean localization (Korea-first)

After OFF (or C005) normalize, display fields go through:

1. **L0/L1** — `_shared/i18n/localize_product.ts` (OFF ko fields + glossary)
2. **L2** — `_shared/i18n/llm_localize.ts` when status is `pending`/`partial` (OFF only)

Design: `docs/design-catalog-ko-localization.md`

Writes `name` (ko), `name_original`, `translation_status`, KO ODbL attribution claim.

### L2 secrets

| Secret | Required | Default |
|--------|----------|---------|
| `CATALOG_LLM_API_KEY` | for L2 | — (aliases: OPENAI / OPENROUTER / XAI_API_KEY) |
| `CATALOG_LLM_BASE_URL` | no | `https://api.openai.com/v1` |
| `CATALOG_LLM_MODEL` | no | `gpt-4o-mini` |
| `FF_CATALOG_LLM_LOCALIZE` | no | on unless `false` |

```bash
supabase secrets set CATALOG_LLM_API_KEY=sk-...
supabase functions deploy catalog-resolve --no-verify-jwt
```

Backfill: `pnpm catalog:localize` (service role + same LLM env).

## Deploy

```bash
supabase functions deploy catalog-resolve --no-verify-jwt
```

Auth: `verify_jwt=false`; client sends `apikey`. Service role used inside for DB writes.
