# Parent spawn template — gate review leaf

Use from the **parent session only** after loading `vita-orchestrator`.
Gate findings go to a **`review_file`** using Status grammar — not handoff `ready|blocked`.

## Hard rules

| Rule | Detail |
|------|--------|
| Writer agent | **`general-purpose`** (must write `review_file`) |
| Research agent | Optional **`explore`** pre-gate only — **no file edits** |
| Never | Use `explore` to write `review_file` (cannot edit files) |
| Never | Pass `persona=` on spawn (parameter does not exist) |
| Depth | Leaf only — do not spawn further agents |
| Legal | G-LEGAL is engineering review only, not counsel |

## Gate ID → checklist

| Gate ID | Checklist path |
|---------|----------------|
| G-SEC | `.claude/skills/_shared/gates/g-sec.md` |
| G-TRUST | `.claude/skills/_shared/gates/g-trust.md` |
| G-LEGAL | `.claude/skills/_shared/gates/g-legal.md` |
| G-QA | `.claude/skills/_shared/gates/g-qa.md` |
| G-DOCS | `.claude/skills/_shared/gates/g-docs.md` |

Status grammar: `.claude/skills/_shared/review-status-grammar.md`

---

## Optional: pre-gate research (`explore` only)

```text
spawn_subagent(
  subagent_type: "explore",
  description: "pre-gate <G-ID> evidence",
  # no capability_mode — explore has shell + read, no edits
  prompt: """
Research only for gate <G-ID>. Do **not** edit or create files.

Scope: <paths / PR / commit range>
Checklist reference (read only): <REPO_ROOT>/.claude/skills/_shared/gates/g-<id>.md
Hard constraints: <REPO_ROOT>/.claude/skills/_shared/hard-constraints.md

Return: evidence summary with file:line citations, suspected risks, open questions.
Do not call spawn_subagent.
"""
)
```

---

## Gate write step (`general-purpose` writes review_file)

```text
spawn_subagent(
  subagent_type: "general-purpose",
  description: "gate <G-ID> review",
  capability_mode: "all",
  isolation: "none",
  prompt: """
## Gate checklist (read fully first)

Apply this checklist:
  <REPO_ROOT>/.claude/skills/_shared/gates/g-<id>.md

Status grammar (required for every finding):
  <REPO_ROOT>/.claude/skills/_shared/review-status-grammar.md

Also read:
  <REPO_ROOT>/.claude/skills/_shared/hard-constraints.md

## Scope under review

- task_id / PR / title: <...>
- paths / globs: <...>
- commit range or diff notes: <...>
- related writer_role (if known): <...>
- prior evidence from explore (if any): <paste or path>

## Outputs

Write all findings to review_file:
  <ABSOLUTE_OR_REPO_RELATIVE_REVIEW_FILE_PATH>

For **each** finding use:

## Finding N: <title>
- **Severity**: critical | high | medium | low | informational
- **Gate**: G-SEC | G-TRUST | G-LEGAL | G-QA | G-DOCS | code-review
- **Location**: path:line
- **Description**: ...
- **Suggestion**: ...
- **Status**: open

At end: summary of CRITICAL/HIGH open counts; blockers vs non-blockers per checklist.

## Forbidden

- Do **not** call spawn_subagent (depth limit 1).
- Do **not** implement product fixes unless the parent explicitly asked for fix-in-pass.
- Do **not** invent persona= parameters.
- Do **not** print secrets.
- Do **not** mark handoff status; this is a review_file only.
- Engineering legal review only for G-LEGAL (not counsel sign-off).
"""
)
```

---

## After gate return (parent)

1. If CRITICAL/HIGH have `Status: open` → spawn domain fix leaf
   (`.grok/prompts/parent-spawn-domain.md`) with the **same** `review_file`.
2. Implementer updates findings to `fixed` / `wontfix` + `Response:`.
3. Re-run this gate template until no CRITICAL/HIGH remain open (or human accepts wontfix).
4. Do **not** treat handoff `status: ready` as gate clean.

## Parent inline alternative

For small diffs, the parent may run the checklist itself and write `review_file`
without spawning — still use the same Status grammar and checklist files.
