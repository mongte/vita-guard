# Vita Guard — Grok agent entrypoints

Project agent protocol lives primarily under Claude-compatible skills and
`CLAUDE.md`. This file is the **Grok-side pointer** (Phase 1 minimal package).

## Canonical docs

| Topic | Location |
|-------|----------|
| Role agents overview | `CLAUDE.md` → **Role agents** section |
| Design SoT | `docs/design-vita-guard-role-agents.md` |
| Parent orchestrator skill | `.claude/skills/vita-orchestrator/SKILL.md` |
| Domain skills | `.claude/skills/vita-{mobile,supabase,catalog,trust,habits}/SKILL.md` |
| Shared protocol (not a skill) | `.claude/skills/_shared/` |
| Gate checklists | `.claude/skills/_shared/gates/{g-sec,g-trust,g-legal,g-qa,g-docs}.md` |
| Role / path matrix | `.claude/skills/_shared/role-catalog.md` |

## Spawn rules (Grok)

1. **Depth limit = 1.** Only the **parent (main) session** may call `spawn_subagent`.
2. **Leaves must not spawn.** Domain and gate workers are terminal; do not instruct
   them to fan out or re-orchestrate.
3. **`vita-orchestrator` is parent-session-only.** Never spawn a subagent whose job
   is “run orchestrator and spawn children.”
4. **No `persona` parameter.** `spawn_subagent` accepts only:
   `prompt`, `description`, `subagent_type`, `background`, `capability_mode`,
   `isolation`, `resume_from`, `cwd`. Personas attach via resolution/roles config
   only — Phase 1 puts skill/gate text **inside `prompt`**.
5. **Types:**
   - `general-purpose` — implementers and gate reviews that **write** files
     (`summary_file`, `review_file`, code)
   - `explore` — research / pre-gate evidence only (**no file edits**; cannot write
     `review_file`)
6. **Capability:** use `capability_mode: all` for implement and gate write leaves;
   omit mode for explore’s built-in toolset. Prefer explore over `read-only` when
   shell is needed for investigation.

## Parent spawn templates

| Template | File |
|----------|------|
| Domain implementer leaf | `.grok/prompts/parent-spawn-domain.md` |
| Gate review leaf | `.grok/prompts/parent-spawn-gate.md` |

Same text is inlined in `vita-orchestrator` for Claude-only sessions.

## Aliases

`@mobile`, `@trust`, `@catalog`, … are a **prompt convention** only (not harness-native).
Parent expands them to skill paths. Full table: `CLAUDE.md` Role agents / orchestrator skill.

## Wiki-first

Before bulk code work: `graphify-out/GRAPH_REPORT.md` → wiki hubs → code
(see `CLAUDE.md` and `.claude/skills/_shared/wiki-first.md`).
