# Role catalog (Phase 1)

| Field | Value |
|-------|--------|
| **catalog_version** | **3** |
| **Source** | `docs/design-vita-guard-role-agents.md` §4.3–4.5, §6.1 (Rev 2: Edge split KD-A21, i18n, real stack-today paths) |
| **Phase-1 skills** | 6 (orchestrator + 5 implementers) |
| **Gates** | 5 checklists under `_shared/gates/` (not full skills) |

Bump `catalog_version` when roles are added/merged or ownership matrix changes.

---

## Phase-1 skills

| role_id | skill | phase | kind | primary_globs / notes |
|---------|-------|-------|------|------------------------|
| `orchestrator` | `vita-orchestrator` | 1 | parent (+ PM breakdown) | `.claude/skills/vita-orchestrator/`, `_shared/` protocol ownership, `CLAUDE.md` role section, `.grok/AGENTS.md` + spawn templates |
| `mobile` | `vita-mobile` | 1 | implementer | `apps/mobile/**` **minus exclusive carve-outs** below |
| `supabase` | `vita-supabase` | 1 | implementer | migrations, tests, config, `_shared/{auth,cors,barcodes}`, `account-delete/**`; **not** domain Edge trees |
| `catalog` | `vita-catalog` | 1 | implementer | `catalog-resolve/**`, `catalog-sync/**` (incl. `index.ts`), `_shared/i18n/**`, catalog adapters, bundle/scripts |
| `trust` | `vita-trust` | 1 | implementer | `issues-sync/**`, `issue-push/**` (incl. `index.ts`), trust adapters, trust-badge, push-register |
| `habits` | `vita-habits` | 1 | implementer | `dose-alarms/**`, `check-in/**`, `widgets/alarms/**`; alarm hooks in `stack-today/use-stack-mutations.ts` per task card |

### Gates (not skills)

| gate_id | file | kind |
|---------|------|------|
| G-SEC | `gates/g-sec.md` | checklist |
| G-TRUST | `gates/g-trust.md` | checklist |
| G-LEGAL | `gates/g-legal.md` | checklist |
| G-QA | `gates/g-qa.md` | checklist |
| G-DOCS | `gates/g-docs.md` | checklist |

**Promotion criteria (gate → skill):** same gate invoked weekly with missing domain nuance → thin `vita-security` etc. without inventing new product Owns paths.

**Not Phase-1 skills:** design, ops (Phase 2); full qa/security/legal/docs/pm skills (folded into gates + orchestrator).

---

## Alias table (prompt convention only)

Harness does **not** resolve `@trust` natively. Parent/human expands to skill path.

| Alias | role_id / skill |
|-------|-----------------|
| `@mobile`, `@expo`, `@fsd` | mobile / vita-mobile |
| `@backend`, `@supabase`, `@rls` | supabase / vita-supabase |
| `@catalog`, `@mfds`, `@dsld`, `@off` | catalog / vita-catalog |
| `@trust`, `@issues`, `@push` | trust / vita-trust |
| `@habits`, `@alarms`, `@checkin` | habits / vita-habits |
| `@tl`, `@orchestrator` | orchestrator (parent only) |
| `@sec`, `@legal`, `@qa`, `@docs` | **gates** g-sec / g-legal / g-qa / g-docs |

---

## Path ownership matrix (§4.5)

**Rule:** Default client writer = `mobile`. Exclusive globs override. Orchestrator **must** set `writer_role` + `owns_paths` on every file-touching task. **Single writer**; other roles review via handoff/gate.

```text
Path / glob                                              Primary writer
───────────────────────────────────────────────────────────────────────
apps/mobile/** (default)                                 mobile
  EXCEPT exclusive:
  apps/mobile/src/features/dose-alarms/**                habits
  apps/mobile/src/features/check-in/**                   habits
  apps/mobile/src/widgets/alarms/**                      habits
  apps/mobile/src/features/stack-today/
    index.ts, keys.ts, swap-intent.ts,                   mobile
    use-my-stack-today.ts
    use-stack-mutations.ts                               mobile default;
                                                         habits if alarm sync/
                                                         cancel/permission hooks
                                                         (task card writer_role)
  apps/mobile/src/features/push-register/**              trust
  apps/mobile/src/widgets/trust-badge/**                 trust
  apps/mobile/assets/catalog/**                          catalog
  apps/mobile/src/features/scan-barcode/**               mobile (primary);
                                                         catalog reviews resolve contract

supabase/migrations/**, tests/**, config.toml            supabase
supabase/functions/_shared/auth.ts, cors.ts, barcodes.ts supabase
supabase/functions/_shared/i18n/**                       catalog
supabase/functions/account-delete/**                     supabase (+ G-LEGAL/G-SEC)
supabase/functions/catalog-resolve/**                    catalog  (incl. index.ts)
supabase/functions/catalog-sync/**                       catalog  (incl. index.ts)
supabase/functions/issues-sync/**                        trust    (incl. index.ts)
supabase/functions/issue-push/**                         trust    (incl. index.ts)
  (auth/cors call sites inside domain index.ts: domain writer;
   supabase reviews consistency via handoff / G-SEC — not co-primary)

supabase/functions/_shared/adapters/
  mfds_catalog.ts, barcode_map.ts, nih_dsld.ts,          catalog
  merge.ts, content_hash.ts
  mfds_issues.ts, issue_link.ts, issue_outbox.ts,        trust
  issue_push.ts
  types.ts, index.ts                                     dual handoff (catalog+trust)

scripts/*catalog*|seed-catalog|localize*|test-adapters*  catalog
scripts/*issue*|manual-link*                             trust
docs/legal/**                                            parent G-LEGAL (+ human)
docs/qa-*.md, perf-baseline.md                           parent G-QA
vita-guard-doc/wiki/**                                   parent G-DOCS (any propose)
.claude/skills/vita-*                                    role owner of that skill
.claude/skills/_shared/**                                orchestrator (protocol)
```

### Edge ownership summary (KD-A21)

| Layer | Owner |
|-------|--------|
| Shared shell libs (`_shared/auth`, `cors`, `barcodes`) | supabase |
| Domain job body + entrypoint (`catalog-*/index.ts`, `issue*/index.ts`) | catalog or trust |
| Account lifecycle function | supabase |
| New unassigned Edge function | supabase scaffolds → then assign domain role |
| `_shared/i18n/**` | catalog |

### stack-today (KD-A22 — real files only)

Under `apps/mobile/src/features/stack-today/` files are only:

- `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts`, `use-stack-mutations.ts`

**There is no `*schedule*` file.** Pure schedule implementation lives in `dose-alarms/**` (habits). Alarm **call sites** are in `use-stack-mutations.ts`.

| File | Writer |
|------|--------|
| `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts` | **mobile** |
| `use-stack-mutations.ts` | **habits** when change is alarm reconcile/cancel/permission sync; **mobile** when stack RPC/mutation shape without alarm side effects; dual handoff if both |

**Never use a `*schedule*` glob.**

---

## Conflict examples

| Situation | Writer | Reviewer |
|-----------|--------|----------|
| Alarm PermissionBanner copy/layout | habits | mobile (shared UI tokens) |
| min-interval logic in dose-alarms | habits | G-QA |
| `use-stack-mutations` alarm reconcile hooks | habits | mobile |
| `use-stack-mutations` stack RPC fields only | mobile | habits (if alarm side-effect risk) |
| `use-my-stack-today` query hydrate | mobile | — |
| Trust badge widget | trust | mobile (product detail composition) |
| Product detail embedding badge | mobile | trust (tier copy) |
| `catalog-resolve/index.ts` cascade logic | catalog | supabase (auth/cors) / G-SEC |
| `issues-sync/index.ts` Confirmed enqueue | trust | supabase (cron auth) / G-TRUST |
| `_shared/i18n/localize_product.ts` | catalog | G-LEGAL if user-facing claim wording |
| `adapters/index.ts` re-export | whoever needs export | other of catalog/trust must ack |
| Offline bundle schema field | catalog | mobile (consume path) |

---

## Enforcement (KD-A15)

Skills encode policy in prose. **Harness does not sandbox paths.** Agents may edit outside Owns; DoD + gates + human review + CI catch violations. Owns is a **responsibility contract**, not a filesystem jail.

---

## Versioning

| Asset | Field | Policy |
|-------|-------|--------|
| Skill | frontmatter `version` | Human semver; unenforced by harness |
| Handoff | `schema_version` | Breaking → bump + orchestrator note |
| This catalog | `catalog_version` | **3** after Edge/stack-today ownership clarifications (Rev 2) |

---

## Related

- Design: `docs/design-vita-guard-role-agents.md`
- Template: `skill-template.md`
- Gates: `gates/*.md`
- Handoffs: `handoff-schema.md`
