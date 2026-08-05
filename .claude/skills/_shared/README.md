# `_shared` — Protocol library (NOT a skill)

**This directory is not a discoverable skill.** There is intentionally **no `SKILL.md`** here. Claude Code and Grok skill discovery must **never** list `_shared` as a slash-invocable skill (`/_shared`, `@_shared`, etc.).

| Field | Value |
|-------|--------|
| **Kind** | Protocol library / templates / gate checklists |
| **Slash skill?** | **No** — never |
| **Tracked** | Yes (git) |
| **Consumers** | All `vita-*` skills, parent orchestrator, gate review prompts |
| **Source of truth** | `docs/design-vita-guard-role-agents.md` |

## Purpose

Shared prose that every Vita Guard role skill and parent orchestrator prompt should load by **relative path**, not by skill name:

- Wiki-first knowledge loading
- Hard product/security constraints (KD citations)
- Handoff schema (cross-role contracts)
- Review Status grammar (gate findings — different from handoff status)
- Skill template (required headings for `vita-*` skills)
- Role catalog + path ownership matrix
- Gate checklists (G-SEC, G-TRUST, G-LEGAL, G-QA, G-DOCS)

Keeping these outside individual skills avoids drift and keeps implementer skills thin.

## Files

| Path | What it is |
|------|------------|
| [`wiki-first.md`](./wiki-first.md) | Graph → query → wiki hubs; stale graph policy |
| [`hard-constraints.md`](./hard-constraints.md) | Non-negotiable KD + key placement overrides |
| [`handoff-schema.md`](./handoff-schema.md) | Cross-role handoff YAML/markdown schema (`ready\|blocked\|needs_decision`) |
| [`review-status-grammar.md`](./review-status-grammar.md) | Gate/code-review findings (`open\|fixed\|wontfix` + `Response`) |
| [`skill-template.md`](./skill-template.md) | Required headings for every `vita-*` skill (Appendix A) |
| [`role-catalog.md`](./role-catalog.md) | Phase-1 roles, gates, path ownership (`catalog_version: 3`) |
| [`gates/g-sec.md`](./gates/g-sec.md) | Security gate checklist |
| [`gates/g-trust.md`](./gates/g-trust.md) | Trust / Confirmed-only push gate |
| [`gates/g-legal.md`](./gates/g-legal.md) | Engineering legal/compliance review (not counsel) |
| [`gates/g-qa.md`](./gates/g-qa.md) | QA / user-visible feature gate |
| [`gates/g-docs.md`](./gates/g-docs.md) | Wiki / design docs freshness gate |

## How to reference from skills and prompts

```text
Read and follow: <repo>/.claude/skills/_shared/hard-constraints.md
Read and follow: <repo>/.claude/skills/_shared/wiki-first.md
```

From a sibling skill body (relative):

```text
../_shared/wiki-first.md
../_shared/hard-constraints.md
../_shared/handoff-schema.md
```

**Do not** invoke as `/_shared` or list `_shared` in skill catalogs as a role.

## Acceptance criteria (library policy)

- [x] **No `SKILL.md` under `_shared/`**
- [x] Never named as a slash skill in docs, orchestrator tables, or smoke lists
- [x] Gate files are **checklists**, not full implementer skills
- [x] Handoff status grammar ≠ review Status grammar (see dedicated files)

## Related

- Design: `docs/design-vita-guard-role-agents.md` (§4.2 layout, §4.4 shared protocol, §5.3 artifacts)
- Local handoffs dir: `.agent/README.md` (≠ `.agents/skills`)
- Domain skills (Phase 1): `vita-orchestrator`, `vita-mobile`, `vita-supabase`, `vita-catalog`, `vita-trust`, `vita-habits`
