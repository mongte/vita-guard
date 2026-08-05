# Skill template (required headings)

**Every** Phase-1 `vita-*` skill copies this structure and fills every heading with real content (no ellipsis-only stubs).

Source: `docs/design-vita-guard-role-agents.md` Appendix A.

Frontmatter load-bearing fields for harness discovery: **`name`** + **`description`** (trigger phrases). Other frontmatter is human/registry metadata only.

**Do not** rely on nested `metadata.owns` for routing — Owns live in the skill body and in `role-catalog.md`.

---

## Template (copy into `vita-<role>/SKILL.md`)

```markdown
---
name: vita-<role>
description: >
  <what this role does + when to use + trigger phrases + what NOT to use for>.
  Triggers: /vita-<role>, <aliases>. Not for <out-of-scope>.
  Carve-outs: <exclusive other roles if any>.
version: 0.1.0
tags: [vita-guard, <role>]
---

# vita-<role>

## Mission

<1 short paragraph: mission, product surface, success criteria in plain language.>

## Session / spawn rules

- **Implementer leaf:** may run as depth-1 subagent; **must not** call `spawn_subagent` / nested Task fan-out.
- **Orchestrator only (if this skill is vita-orchestrator):** parent session only; never as a nested fan-out agent.
- Load `../_shared/hard-constraints.md` and `../_shared/wiki-first.md` before edits.
- Do not invent `persona=` spawn parameters (not supported).
- Write `summary_file` when parent provides a path; use handoff schema for cross-role contracts; use review Status grammar only when fixing a `review_file`.

## Owns

- **Exclusive globs:**
  - `<path/**>`
- **Default globs (if any):**
  - `<path/**>` minus carve-outs
- **Dual-review paths:**
  - `<path>` — requires handoff ack from <other role>
- **Does not primarily own:**
  - `<paths owned by other roles>`
- **Writer notes:** task card `writer_role` + `owns_paths` win for ambiguous files (e.g. stack-today alarm hooks).

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code).
2. Always: `../_shared/hard-constraints.md`.
3. Role hubs (titles must exist under `vita-guard-doc/wiki/`):
   - `<Hub-1>`
   - `<Hub-2>`
4. Design docs if relevant:
   - `docs/<design-*.md>`
5. Related KD: list numbers (e.g. KD8, KD20).

## Tools

- Edit under Owns; run project lint/typecheck/tests as applicable (`pnpm --filter …`).
- Related skills (load before live external calls):
  - `foodsafetykorea-api` / `openfoodfacts-api` / `nih-dsld-api` as role-appropriate
- **Key placement:** server/Edge/scripts only — **override** any API skill text that places MFDS keys in `apps/mobile` (see hard-constraints).
- Supabase MCP: inspect-only unless user explicitly approves mutations this session.
- Shell for tests/smoke; do not print secrets.

## Forbidden

- Violating `../_shared/hard-constraints.md` (service_role in mobile, Confirmed-only push, Model B, medical claims, etc.).
- Editing exclusive globs of another role without task-card reassignment / handoff.
- Spawning subagents from a leaf.
- Logging or pasting API keys, service role JWTs, or cron secrets.
- Enabling `ff_anon_search` or weakening RLS without KD + gates.
- <role-specific forbidden bullets>

## Execution

1. **Wiki-first** — graph report, hubs, hard-constraints.
2. **Read task card** — `writer_role`, `owns_paths`, `acceptance_criteria`, `gates_required`, `blocked_by`.
3. **Confirm ownership** — if path is exclusive to another role, stop and hand back to parent.
4. **Implement smallest change** that meets AC; preserve FSD/import and Edge auth conventions as relevant.
5. **Self-check DoD** below; run lint/typecheck/tests in scope.
6. **Write `summary_file`** if path provided (include wiki-first + hard-constraints checks).
7. **Emit handoffs** (`../_shared/handoff-schema.md`) when cross-role contracts or dual-review paths changed.
8. **Do not** run parent gates unless task explicitly says so; leave `gates_required` for parent.

## Definition of Done

- [ ] AC on task card satisfied
- [ ] Owns paths only (or dual-review handoff opened)
- [ ] Wiki-first + hard-constraints self-check done
- [ ] Lint / typecheck / targeted tests for touched packages
- [ ] No service_role / MFDS / DSLD secrets in client paths
- [ ] `summary_file` written (if requested)
- [ ] Handoffs emitted when contracts changed
- [ ] Residual risks listed for parent
- [ ] `gates_required` left for parent if not self-checkable
- [ ] <role-specific DoD items>

## Handoffs

- When to write a handoff: contract/API shape change, dual-review path, or consumer needs new error codes / props.
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical `to_role` targets:
  - <role> → <role>
- Dual-review: both sides ack before merge when listed under Owns.

## Related

- Skills: `vita-*`, API skills as needed
- Gates: `../_shared/gates/g-sec.md`, `g-trust.md`, `g-legal.md`, `g-qa.md`, `g-docs.md`
- Catalog: `../_shared/role-catalog.md`
- Design: `docs/design-vita-guard-role-agents.md`
- Local handoffs: `.agent/handoffs/` (gitignored)
```

---

## Authoring checklist (PR-A2+)

- [ ] Unique `name`; `description` includes triggers and carve-outs
- [ ] Every Must-read wiki title resolves on disk under `vita-guard-doc/wiki/`
- [ ] Owns matches `role-catalog.md` matrix (`catalog_version: 3`)
- [ ] Forbidden restates hard-constraints that this role most often hits
- [ ] No empty headings; no “TODO fill later” in shipped skills
- [ ] Orchestrator skill additionally states parent-only + depth-1 + no persona spawn param

---

## Related files

- `role-catalog.md` — who exists in Phase 1
- `handoff-schema.md` / `review-status-grammar.md` — output artifacts
- `README.md` — `_shared` is not a skill
