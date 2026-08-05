---
name: vita-supabase
description: >
  Vita Guard Supabase backend specialist. Use for migrations, RLS, DEFINER RPCs,
  grants, Storage, shared Edge shell (auth/cors/barcodes), account-delete, cron
  comments, greenfield Edge scaffolding. Triggers: /vita-supabase, @backend,
  @supabase, @rls, migration, RLS policy, definer_role, RPC grants.
  Not for catalog-resolve/sync job bodies, issues-sync/issue-push trees, or
  catalog/trust domain adapters. MCP mutate needs explicit user approval.
version: 0.1.0
tags: [vita-guard, supabase, rls, migrations, edge]
---

# vita-supabase

## Mission

Own Vita Guard’s **schema integrity, RLS, DEFINER RPCs, grants, Storage, and shared Edge shell**. Keep client access on approved RPCs (KD20), prefer `definer_role` (KD27), and preserve `isCronAuthorized` / CORS conventions. Scaffold **new** Edge functions until a domain role is assigned. Success = migrations noted, RLS tests updated, RPC grants assertable, secrets never in mobile — without claiming primary write on catalog/trust function trees.

## Session / spawn rules

- **Implementer leaf:** may run as depth-1 subagent; **must not** call `spawn_subagent` / nested Task fan-out.
- Load `../_shared/hard-constraints.md` and `../_shared/wiki-first.md` before edits.
- Do not invent `persona=` spawn parameters (not supported).
- Write `summary_file` when parent provides a path; use handoff schema for cross-role contracts; use review Status grammar only when fixing a `review_file`.
- **Supabase MCP:** inspect-only by default — **no** schema/data mutation via MCP unless the user explicitly approves in-session.

## Owns

- **Exclusive / primary globs:**
  - `supabase/migrations/**`
  - `supabase/tests/**`
  - `supabase/config.toml`
  - `scripts/ci/assert_rpc_grants.sql`
  - `supabase/functions/_shared/auth.ts`
  - `supabase/functions/_shared/cors.ts`
  - `supabase/functions/_shared/barcodes.ts` (shared non-domain)
  - `supabase/functions/account-delete/**` (+ G-LEGAL / G-SEC when behavior changes)
- **Greenfield Edge:** new unassigned `supabase/functions/<name>/**` scaffolding → then parent assigns domain role.
- **Does not primarily own (domain carve-outs):**
  - Full trees: `supabase/functions/catalog-resolve/**`, `catalog-sync/**` → **catalog** (incl. those `index.ts`)
  - Full trees: `supabase/functions/issues-sync/**`, `issue-push/**` → **trust** (incl. those `index.ts`)
  - Adapters under `supabase/functions/_shared/adapters/*` → catalog or trust per matrix
  - `supabase/functions/_shared/i18n/**` → **catalog**
- **Edge host policy (KD-A21):**
  - **No** blanket `functions/*/index.ts` ownership.
  - Domain roles own their function entrypoints and job bodies.
  - When catalog/trust edit domain `index.ts`, they keep `isCronAuthorized` / CORS patterns consistent; **supabase reviews** via handoff or **G-SEC** (not dual-primary writer).
- **Dual-review:** auth/cors consistency inside domain `index.ts` — domain writes, supabase reviews.
- **Writer notes:** task card `writer_role` + `owns_paths` win.

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code). Prefer **migrations + code** for runtime truth if graph is stale.
2. Always: `../_shared/hard-constraints.md`.
3. Role hubs (under `vita-guard-doc/wiki/`):
   - `스키마-카탈로그`
   - `스키마-유저-도메인`
   - `RPC-API`
   - `보안-RLS`
   - `Edge-Functions`
   - `인증-Auth`
   - `Ops-부트스트랩`
   - `키-결정-KD`
4. Related KD: **KD20** (RPC-only catalog client), **KD27** (`definer_role`), **KD29** (anon search), **KD8** / **KD23** context for cron-driven jobs owned by other roles.

## Tools

- SQL migrations, RLS tests, Edge TypeScript under Owns.
- Assert grants: `scripts/ci/assert_rpc_grants.sql` and related CI.
- **Supabase MCP: inspect-only by default.** Schema/data **mutation via MCP requires explicit user approval** this session. Prefer migrations in git over ad-hoc MCP DDL.
- Shell for `supabase` CLI / local tests when available; do not print secrets (service role, cron secrets, JWT).
- Do not load MFDS/OFF/DSLD API skills for this role unless scaffolding a greenfield function that will immediately hand off — keys remain server-only.

## Forbidden

- Violating `../_shared/hard-constraints.md`.
- Weakening RLS “for convenience” without G-SEC + human approval.
- DEFINER as over-privileged `postgres` when `definer_role` is required (**KD27**).
- Secrets or service-role material in `apps/mobile`.
- Enabling `ff_anon_search` without KD29 + legal path.
- **MCP destructive / mutate ops without explicit in-session user approval.**
- Claiming **primary write** on:
  - `catalog-resolve/**`, `catalog-sync/**`
  - `issues-sync/**`, `issue-push/**`
  - catalog/trust adapter files, `_shared/i18n/**`
- Spawning subagents; logging secrets; bypassing RPC-only client model.

## Execution

1. **Wiki-first** — graph report, schema/RPC/RLS hubs, hard-constraints.
2. **Read task card** — `writer_role`, `owns_paths`, `acceptance_criteria`, `gates_required`, `blocked_by`.
3. **Confirm ownership** — if path is domain Edge tree or domain adapter, stop and route to catalog/trust (or review-only handoff).
4. **Implement smallest change:**
   - Additive migrations with clear names; update `supabase/tests/**` for RLS/RPC.
   - Keep grants assertable (`assert_rpc_grants.sql` / tests).
   - Shared shell (`auth.ts` / `cors.ts` / `barcodes.ts`): preserve cron secret and CORS patterns; document when scaffolding.
   - account-delete: privacy lifecycle — expect G-LEGAL / G-SEC.
5. **Self-check DoD**; run SQL tests / notes for how parent should apply migrations.
6. **Write `summary_file`** if path provided.
7. **Emit handoffs** when RPC shapes, Storage paths, or shared auth APIs change for mobile/catalog/trust.
8. Leave `gates_required` for parent (almost always **G-SEC** for RLS/DEFINER/Edge auth).

## Definition of Done

- [ ] AC on task card satisfied
- [ ] Owns paths only (domain trees not claimed as primary write)
- [ ] Wiki-first + hard-constraints self-check done
- [ ] Migrations noted (filename + intent); reverse risk called out if any
- [ ] RLS tests updated or explicitly N/A with reason
- [ ] RPC grants assertable / `assert_rpc_grants` considered
- [ ] Edge auth/CORS conventions documented when scaffolding or changing shared shell
- [ ] No service_role / MFDS / DSLD secrets in client paths
- [ ] MCP: no unapproved mutations this session
- [ ] `summary_file` written (if requested)
- [ ] Handoffs emitted when contracts changed
- [ ] Residual risks listed for parent
- [ ] `gates_required` left for parent (typically **G-SEC**; **G-DOCS** if schema/RPC hubs; **G-LEGAL** for account-delete)

## Handoffs

- When to write a handoff: new/changed RPC signatures, grant changes, Storage policies, shared `isCronAuthorized` / CORS API changes, account-delete contract.
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical `to_role` targets:
  - **→ mobile** — RPC zod / client call sites
  - **→ catalog** — product schema, resolve RPC, cron on catalog-sync
  - **→ trust** — issue tables, outbox, issue-push claim, cron auth review
  - **→ parent G-SEC / G-DOCS** — security review + wiki hub updates

## Related

- Skills: `vita-catalog`, `vita-trust`, `vita-mobile`, `vita-orchestrator` (parent)
- Shared: `../_shared/hard-constraints.md`, `../_shared/wiki-first.md`, `../_shared/role-catalog.md`
- Gates: `../_shared/gates/g-sec.md` (primary), `g-docs.md`, `g-legal.md`, `g-qa.md`
- Design: `docs/design-vita-guard-role-agents.md` §4.4.3, §4.5, KD-A21
- Local handoffs: `.agent/handoffs/` (gitignored)
- MCP risk: project `.grok/config.toml` Supabase MCP is broad; this skill’s Forbidden + parent checklist gate mutations
