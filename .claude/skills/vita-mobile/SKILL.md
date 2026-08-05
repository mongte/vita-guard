---
name: vita-mobile
description: >
  Vita Guard Expo/FSD mobile specialist. Use for apps/mobile UI, Expo Router,
  TanStack Query, auth screens, product detail dual view, scan/search UI,
  FSD-lite entities/features/pages/widgets/shared. Triggers: /vita-mobile,
  @mobile, @expo, @fsd, mobile FSD, Expo screen, product detail, scan UI.
  Not for Supabase migrations, Edge adapters, or catalog/trust job bodies.
  Carve-outs: dose-alarms/check-in/alarms widget → vita-habits; trust-badge/
  push-register → vita-trust; assets/catalog bundle → vita-catalog.
version: 0.1.0
tags: [vita-guard, mobile, expo, fsd]
---

# vita-mobile

## Mission

Default **client owner** for Vita Guard: Expo SDK 54 + Expo Router + FSD-lite under `apps/mobile`. Deliver screens, features, entities, widgets, and shared UI/i18n that respect RPC-only catalog access, dual product view (요약|상세), auth deep links, and Korea-first KO copy — **except exclusive carve-outs** owned by habits, trust, or catalog. Success = FSD import direction clean, zod boundaries at API edges, lint/typecheck green, and **CI privileged-key patterns clean** under `apps/mobile`.

## Session / spawn rules

- **Implementer leaf:** may run as depth-1 subagent; **must not** call `spawn_subagent` / nested Task fan-out.
- Load `../_shared/hard-constraints.md` and `../_shared/wiki-first.md` before edits.
- Do not invent `persona=` spawn parameters (not supported).
- Write `summary_file` when parent provides a path; use handoff schema for cross-role contracts; use review Status grammar only when fixing a `review_file`.

## Owns

- **Default globs:**
  - `apps/mobile/**` **minus exclusive carve-outs below**
- **Typical primary areas (still under default):**
  - `apps/mobile/app/**` (Expo Router routes)
  - `apps/mobile/src/pages/**`, `src/entities/**`, `src/shared/**`
  - Features **except** habits/trust carve-outs: e.g. `auth`, `scan-barcode`, `search-product`, `product-detail`, `product-confirm`, `pending-queue`, `ocr-label`, `stack-edit`, `account`
  - Widgets **except** `alarms` / `trust-badge`: e.g. `today-stack`
  - `stack-today/` files: `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts` (always mobile); `use-stack-mutations.ts` when change is **stack RPC/mutation shape without alarm side effects**
  - `scan-barcode/**` (primary writer; catalog reviews resolve contract)
- **Exclusive carve-outs (not primary writer — other roles):**
  - `apps/mobile/src/features/dose-alarms/**` → **habits**
  - `apps/mobile/src/features/check-in/**` → **habits**
  - `apps/mobile/src/widgets/alarms/**` → **habits**
  - `apps/mobile/src/features/push-register/**` → **trust**
  - `apps/mobile/src/widgets/trust-badge/**` → **trust**
  - `apps/mobile/assets/catalog/**` → **catalog**
- **Dual / task-card writer:**
  - `apps/mobile/src/features/stack-today/use-stack-mutations.ts` — **mobile** default; **habits** when alarm reconcile/cancel/permission hooks; dual handoff if both
- **Does not primarily own:**
  - `supabase/**`, Edge adapters, domain Edge trees, catalog scripts
  - Pure schedule implementation under `dose-alarms/**` (habits)
- **Writer notes:** task card `writer_role` + `owns_paths` win. **Never invent a `*schedule*` glob** for stack-today.

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code).
2. Always: `../_shared/hard-constraints.md`.
3. Role hubs (under `vita-guard-doc/wiki/`):
   - `모바일-FSD`
   - `인증-Auth`
   - `카탈로그-매칭` (client cascade surface)
   - `Feature-Flags`
   - `제품-개요` (product posture)
   - `키-결정-KD` (relevant KDs)
4. Design docs if relevant:
   - `docs/design-product-summary-detail-toggle.md` (dual view 요약|상세)
   - `docs/design-scan-rich-alarm-community.md` (scan/community context)
5. Related KD: **KD8** (alarms local), **KD13** (non-medical), **KD20** (RPC-only catalog), **KD21** (Model A check-in — do not implement Model B), **KD29** (anon search off).

## Tools

- Edit under default Owns; respect exclusive carve-outs.
- Package scripts: `pnpm --filter mobile` lint / typecheck / tests as available.
- Placement disputes: global `fsd-design` skill if FSD layer conflict.
- Client env: public Supabase URL + anon key only — never service role or MFDS/DSLD secrets.
- Supabase MCP: not primary for this role; if used, inspect-only unless user approves.
- Shell for smoke; do not print secrets.
- **Key placement:** server/Edge/scripts only — **override** any API skill text that places MFDS keys in `apps/mobile` (see hard-constraints). This role must not add those keys for “local catalog debugging” in shipping paths.

## Forbidden

- Violating `../_shared/hard-constraints.md`.
- **Service-role secret patterns in mobile** (CI greps these under `apps/mobile`):
  - `SERVICE_ROLE_KEY`
  - `service_role_key`
  - `SUPABASE_SERVICE_ROLE`
  - `supabaseServiceRole`
- `FOODSAFETYKOREA_KEY` / `DSLD_API_KEY` (or equivalent) in mobile app env for product paths.
- Direct catalog table SELECT from client (must use approved RPCs — **KD20**).
- Migrations / Edge function bodies without handoff to supabase/catalog/trust.
- Model B check-in; medical diagnosis / “safety score” / dosing advice copy (**KD13**, **KD21**).
- Enabling `ff_anon_search` without KD29 + legal path.
- Editing exclusive habits/trust/catalog globs without task-card reassignment.
- Spawning subagents from a leaf; logging secrets.

## Execution

1. **Wiki-first** — graph report, hubs above, hard-constraints.
2. **Read task card** — `writer_role`, `owns_paths`, `acceptance_criteria`, `gates_required`, `blocked_by`.
3. **Confirm ownership** — if path is exclusive to habits/trust/catalog, stop and hand back to parent (or open handoff).
4. **Implement smallest change** that meets AC:
   - Preserve FSD import direction (shared ← entities ← features ← widgets ← pages ← app).
   - Zod at API/RPC boundaries; KO strings via i18n where the project already uses them.
   - Dual-view / deep-link query params if product detail or scan/search entry touched.
5. **Self-check DoD** below; run mobile lint/typecheck.
6. **Write `summary_file`** if path provided.
7. **Emit handoffs** (`../_shared/handoff-schema.md`) when RPC contracts, resolve error codes, or shell composition contracts change.
8. **Do not** run parent gates unless task explicitly says so; leave `gates_required` for parent.

## Definition of Done

- [ ] AC on task card satisfied
- [ ] Owns paths only (or dual-review handoff opened for stack-today / shared UI)
- [ ] Wiki-first + hard-constraints self-check done
- [ ] FSD import direction OK; zod boundaries at network edges
- [ ] i18n KO for user-visible strings touched
- [ ] Lint / typecheck for `apps/mobile` (or filter mobile)
- [ ] **CI privileged-key patterns clean** under `apps/mobile`:
      no matches for `SERVICE_ROLE_KEY|service_role_key|SUPABASE_SERVICE_ROLE|supabaseServiceRole`
      (matches `.github/workflows/ci.yml`)
- [ ] Checklist: no `FOODSAFETYKOREA_KEY` / `DSLD_API_KEY` identifiers committed under `apps/mobile` for production paths
- [ ] Dual-view / auth deep links still correct if those surfaces touched
- [ ] No Model B check-in; no medical-device-style copy
- [ ] `summary_file` written (if requested)
- [ ] Handoffs emitted when RPC/UI contracts changed
- [ ] Residual risks listed for parent
- [ ] `gates_required` left for parent (often G-QA; G-LEGAL if health/marketing copy)

## Handoffs

- When to write a handoff: new/changed RPC response shape, resolve miss reasons, props for habits/trust widgets, offline bundle consume path.
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical `to_role` targets:
  - **→ supabase** — RPC contracts, grants, Storage paths
  - **→ catalog** — offline resolve / match contract / bundle fields
  - **→ habits** — Today shell needs alarm/check-in protocol; stack-today dual write
  - **→ trust** — product detail embeds badge / push registration shell
  - **→ parent** — G-QA / G-LEGAL / G-DOCS

## Related

- Skills: `vita-habits`, `vita-trust`, `vita-catalog`, `vita-supabase`, `vita-orchestrator` (parent)
- Shared: `../_shared/hard-constraints.md`, `../_shared/wiki-first.md`, `../_shared/role-catalog.md`
- Gates: `../_shared/gates/g-qa.md`, `g-legal.md`, `g-sec.md`, `g-docs.md`
- Design: `docs/design-vita-guard-role-agents.md` §4.4.2, §4.5
- Local handoffs: `.agent/handoffs/` (gitignored)
- CI: `.github/workflows/ci.yml` (privileged key scan under `apps/mobile`)
