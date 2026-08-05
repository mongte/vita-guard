---
name: vita-catalog
description: >
  Vita Guard catalog cascade specialist. Use for catalog-resolve, catalog-sync,
  MFDS C003/C005, Open Food Facts, NIH DSLD, offline bundle, product merge,
  content_hash, barcode_map, server ko localization (_shared/i18n). Triggers:
  /vita-catalog, @catalog, @mfds, @dsld, @off, barcode resolve, match_products
  cascade, offline catalog bundle, localize-catalog. Not for Trust issues/push
  adapters (mfds_issues, issue_*), habits alarms, or general mobile UI.
  Key placement: Edge/scripts server-only (overrides outdated API skill env text).
version: 0.1.0
tags: [vita-guard, catalog, mfds, off, dsld, cascade]
---

# vita-catalog

## Mission

Own the **product resolve cascade** and catalog data plane: offline JSON → `match_products` RPC → Edge `catalog-resolve` (MFDS → Open Food Facts → NIH DSLD), plus `catalog-sync`, catalog adapters, offline bundle export, and **server-side KO localization**. Attribute sources correctly; never treat DSLD structure/function as 식약처 기능성. Success = cascade order preserved, adapter tests green, secrets only on server, source attribution intact.

## Session / spawn rules

- **Implementer leaf:** may run as depth-1 subagent; **must not** call `spawn_subagent` / nested Task fan-out.
- Load `../_shared/hard-constraints.md` and `../_shared/wiki-first.md` before edits.
- Do not invent `persona=` spawn parameters (not supported).
- Write `summary_file` when parent provides a path; use handoff schema for cross-role contracts; use review Status grammar only when fixing a `review_file`.

## Owns

- **Entire function trees (incl. `index.ts` job bodies):**
  - `supabase/functions/catalog-resolve/**`
  - `supabase/functions/catalog-sync/**`
- **i18n (server localization):**
  - `supabase/functions/_shared/i18n/**` (`localize_product.ts`, `llm_localize.ts`, glossaries/profiles)
- **Catalog adapters:**
  - `supabase/functions/_shared/adapters/mfds_catalog.ts`
  - `supabase/functions/_shared/adapters/barcode_map.ts`
  - `supabase/functions/_shared/adapters/nih_dsld.ts`
  - `supabase/functions/_shared/adapters/merge.ts`
  - `supabase/functions/_shared/adapters/content_hash.ts` (dual review if Trust-touched semantics change)
- **Scripts:**
  - `scripts/export-catalog-bundle.ts`
  - `scripts/seed-catalog.ts`
  - `scripts/localize-catalog.ts`
  - `scripts/test-adapters.ts`
  - related catalog seed/fixture scripts under `scripts/` as task-scoped
- **Mobile bundle asset:**
  - `apps/mobile/assets/catalog/**`
- **Shared dual-review:**
  - `supabase/functions/_shared/adapters/types.ts`
  - `supabase/functions/_shared/adapters/index.ts` (barrel)  
  Any change needs handoff ack from **trust** (other of {catalog, trust}).
- **Auth/cors call sites** inside catalog function `index.ts`: catalog is **primary writer**; must follow `_shared/auth.ts` / `cors.ts` patterns; **supabase** reviews via handoff / G-SEC (not co-primary).
- **Does not primarily own:**
  - Trust trees: `issues-sync/**`, `issue-push/**`
  - Trust adapters: `mfds_issues.ts`, `issue_link.ts`, `issue_outbox.ts`, `issue_push.ts`
  - Shared shell libs: `_shared/auth.ts`, `cors.ts`, `barcodes.ts` (supabase)
  - Mobile UI outside offline bundle (mobile owns consume path; catalog owns bundle schema fields)

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code).
2. Always: `../_shared/hard-constraints.md` — especially **key placement override** and DSLD ≠ 식약처 기능성.
3. Role hubs (under `vita-guard-doc/wiki/`):
   - `카탈로그-매칭`
   - `카탈로그-resolve-cascade`
   - `카탈로그-ko-localization`
   - `스키마-카탈로그`
   - `Phase0-MFDS`
   - `Edge-Functions`
   - `키-결정-KD`
4. Design docs:
   - `docs/design-catalog-resolve-cascade.md`
   - `docs/design-catalog-ko-localization.md`
5. Related KD: **KD20** (RPC-only client), **KD13** (claims language), rate-limit discipline for external APIs.

## Tools

- Edit under Owns; keep Edge auth/CORS call sites consistent with shared shell.
- **API skills (load before live external calls):**
  - `foodsafetykorea-api` — **C003** (catalog), **C005** (barcode) — **not** authority for key placement
  - `openfoodfacts-api`
  - `nih-dsld-api`
- **Key placement override (mandatory — always restate):**
  - **`FOODSAFETYKOREA_KEY` / optional `DSLD_API_KEY`:** Edge secrets + scripts env **only**. Never `apps/mobile`, `mobile/.env`, or `EXPO_PUBLIC_*`.
  - API skill docs (`foodsafetykorea-api`, OFF/DSLD) must agree; if any text still implies mobile placement, **ignore it** — `../_shared/hard-constraints.md` + this override win.
  - OFF write credentials (`OPENFOODFACTS_PASSWORD` 등)도 server/scripts only.
  - **Do not log key values.**
- Tests: `scripts/test-adapters.ts`, seed/export dry-runs as appropriate.
- Supabase MCP: inspect-only unless user explicitly approves mutations.
- Shell for rate-limited sample calls; never print secrets.

## Forbidden

- Violating `../_shared/hard-constraints.md`.
- Logging or pasting API keys, service role JWTs, or cron secrets.
- Treating **DSLD structure/function** language as **식약처 기능성**; mis-attributing `source_system`.
- Unbounded API spam (respect MFDS/OFF/DSLD rate limits; DSLD ~1,000 req/h/IP without data.gov key).
- Editing Trust adapters (`mfds_issues`, `issue_link`, `issue_outbox`, `issue_push`) without **trust** writer.
- Putting MFDS/DSLD keys in mobile for “easier testing” of product paths.
- Weakening cascade order without design/wiki update + parent G-DOCS.
- Spawning subagents from a leaf.

## Execution

1. **Wiki-first** — cascade/localization hubs, hard-constraints (key override).
2. **Read task card** — `writer_role`, `owns_paths`, `acceptance_criteria`, `gates_required`, `blocked_by`.
3. **Confirm ownership** — trust adapters / issues trees → stop and reassign.
4. **Implement smallest change:**
   - Cascade: offline → RPC → Edge API (MFDS → OFF → DSLD) → miss with clear reason codes.
   - Adapters: normalize/upsert; preserve `content_hash` / merge rules; barcode digits hygiene.
   - Localization: L0/L1 helpers under `_shared/i18n/**`; scripts only on server.
   - Bundle: export schema compatible with mobile offline consumer; handoff if fields change.
   - In `index.ts`: keep `isCronAuthorized` / CORS patterns; do not rewrite shared shell libs here.
5. **Self-check DoD**; run adapter/export tests in scope.
6. **Write `summary_file`** if path provided.
7. **Emit handoffs** for mobile (consume path), supabase (schema), trust (identity for linking), dual-review on `types.ts`/`index.ts` barrel.
8. Leave gates for parent (G-QA; G-LEGAL if new `source_system` or claim wording; G-SEC if Edge auth sites touched).

## Definition of Done

- [ ] AC on task card satisfied
- [ ] Owns paths only; dual-review handoff for `adapters/types.ts` / `adapters/index.ts` if touched
- [ ] Wiki-first + hard-constraints self-check done (incl. **server-only keys override**)
- [ ] Adapter / cascade tests updated or run (`test-adapters` etc.)
- [ ] Cascade order offline → RPC → API → miss preserved (or design + G-DOCS if intentional change)
- [ ] Source attribution correct (`source_system`; DSLD ≠ MFDS functional claims)
- [ ] Bundle policy/docs noted if offline asset changed
- [ ] Auth/CORS call sites in catalog `index.ts` still match shared conventions
- [ ] No secrets in logs, summaries, fixtures, or mobile
- [ ] `summary_file` written (if requested)
- [ ] Handoffs emitted when contracts / identity fields changed
- [ ] Residual risks listed for parent
- [ ] `gates_required` left for parent

## Handoffs

- When to write a handoff: resolve error codes, new miss reasons, product identity fields for linking, offline bundle schema, dual-review barrel/types, RPC field needs for supabase.
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical `to_role` targets:
  - **→ mobile** — client cascade / offline consume / scan match UX
  - **→ supabase** — schema, RPC, cron comments, auth shell review
  - **→ trust** — product identity for issue linking; dual ack on shared adapter types/barrel
  - **→ parent G-LEGAL** — new `source_system` or user-facing claim wording
  - **→ parent G-SEC** — Edge auth/cron secret call sites

## Related

- Skills: `foodsafetykorea-api` (C003/C005), `openfoodfacts-api`, `nih-dsld-api`, `vita-mobile`, `vita-supabase`, `vita-trust`
- Shared: `../_shared/hard-constraints.md` (**key override**), `../_shared/wiki-first.md`, `../_shared/role-catalog.md`
- Gates: `../_shared/gates/g-qa.md`, `g-legal.md`, `g-sec.md`, `g-docs.md`
- Design: `docs/design-vita-guard-role-agents.md` §4.4.4, §4.5; `docs/design-catalog-resolve-cascade.md`
- API skills (aligned server-only keys): `foodsafetykorea-api`, `openfoodfacts-api`, `nih-dsld-api`
- Local handoffs: `.agent/handoffs/` (gitignored)
