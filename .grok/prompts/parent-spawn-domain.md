# Parent spawn template — domain implementer leaf

Use from the **parent session only** after loading `vita-orchestrator`.
Paste skill text paths into `prompt` (Phase 1 — no `persona=` spawn param).

## When to use

- File-touching work owned by a Phase-1 implementer:
  `vita-mobile` | `vita-supabase` | `vita-catalog` | `vita-trust` | `vita-habits`
- Fix pass against an existing `review_file` (still a domain leaf, not a gate)

## Spawn call

```text
spawn_subagent(
  subagent_type: "general-purpose",
  description: "<3-5 word label>",
  capability_mode: "all",
  isolation: "none",          # or "worktree" if parallel writers may clash
  # background: true          # optional for independent parallel leaves
  # resume_from: "<id>"       # optional after explore research (same type)
  prompt: """
## Role skill (read fully first)

Read and follow:
  <REPO_ROOT>/.claude/skills/vita-<ROLE>/SKILL.md

Also read (mandatory):
  <REPO_ROOT>/.claude/skills/_shared/hard-constraints.md
  <REPO_ROOT>/.claude/skills/_shared/wiki-first.md

If cross-role contracts or dual-review paths apply, also:
  <REPO_ROOT>/.claude/skills/_shared/handoff-schema.md

If this is a fix pass on gate findings, also:
  <REPO_ROOT>/.claude/skills/_shared/review-status-grammar.md
  and the review_file path below.

## Task card

- task_id: <T##>
- title: <short title>
- role_id: <mobile|supabase|catalog|trust|habits>
- writer_role: <same or task-specific writer>
- owns_paths:
  - <path or glob>
- acceptance_criteria:
  - [ ] <testable AC>
- gates_required:
  - <G-SEC|G-TRUST|G-LEGAL|G-QA|G-DOCS as needed>
  (Parent will run gates. Do not self-declare security/legal clean.)
- blocked_by:
  - <other task_id or empty>
- must_read_wiki:
  - <hub titles under vita-guard-doc/wiki/>
- related_kd:
  - <KD numbers if any>

## Outputs

1. Implement the smallest change that meets AC within owns_paths.
2. Write completion narrative to summary_file:
     <ABSOLUTE_OR_REPO_RELATIVE_SUMMARY_PATH>
   Include: wiki-first check, hard-constraints self-check, DoD checklist, residual risks.
3. If contracts/API shapes or dual-review paths changed, write a handoff using
   handoff-schema.md (schema_version: 1) under .agent/handoffs/ or as PR body section.
4. If fixing a review_file: for each finding set
   Status: fixed | wontfix and Response: <what changed or why>.

## Forbidden

- Do **not** call spawn_subagent or nested Task fan-out (depth limit 1).
- Do **not** invent persona= or other non-existent spawn parameters.
- Do **not** print secrets (API keys, service_role JWTs, cron secrets).
- Do **not** edit exclusive globs of another role without parent reassignment.
- Do **not** put MFDS/DSLD keys or service_role material in apps/mobile.
- Stay within writer_role / owns_paths; Owns is a responsibility contract (no FS jail).
"""
)
```

## Fill-in checklist (parent)

- [ ] `<ROLE>` matches path matrix / exclusive carve-outs (`role-catalog.md`)
- [ ] `owns_paths` is concrete; single writer
- [ ] Absolute or unambiguous paths for skill + summary_file (+ review_file if fix)
- [ ] Leaf prompt includes **do not spawn**
- [ ] No `persona` argument on the spawn call
- [ ] Related API skills mentioned in domain skill (catalog/trust load those themselves)

## After return

- Collect `summary_file` and any handoffs.
- Run `gates_required` via parent inline or `parent-spawn-gate.md`.
- If CRITICAL/HIGH remain open, re-spawn this template with the same `review_file`.
