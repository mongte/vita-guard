# Handoff schema (cross-role contracts)

**Purpose:** Cross-role **contracts** (API shapes, path ownership, dual-review ack, acceptance criteria).  
**Not** the same as gate `review_file` findings — see `review-status-grammar.md`.

Design ref: `docs/design-vita-guard-role-agents.md` §5.3, KD-A19.

| Field | Value |
|-------|--------|
| **schema_version** | `1` |
| **Location** | `.agent/handoffs/<timestamp>-<from>-to-<to>.md` (**gitignored**) or a PR body section for multi-human work |
| **Status values** | `ready` \| `blocked` \| `needs_decision` |
| **Writer rule** | Single primary `writer_role` per path; others review via handoff/gate |

---

## Required fields

| Field | Type | Description |
|-------|------|-------------|
| `schema_version` | int | Breaking change → bump + orchestrator note |
| `from_role` | role_id | Producer of the handoff |
| `to_role` | role_id | Intended consumer |
| `task_id` | string | Parent task card id |
| `status` | enum | `ready` \| `blocked` \| `needs_decision` |
| `writer_role` | role_id | Who owns the implementation for listed paths |
| `single_writer` | bool | Should be `true` (enforced by convention) |
| `owns_paths` | string[] | Globs/paths this handoff covers |
| `gates_required` | string[] | Often empty on pure contract handoffs; may list `G-SEC` etc. for consumer |
| `acceptance_criteria` | checklist | What `to_role` must satisfy / verify |
| `blocked_by` | string[] | Task ids or dependencies |
| `related_wiki` | string[] | Wiki hub titles |
| `kd_refs` | string[] | e.g. `KD20` |
| `contract` | object | `summary`, `inputs`, `outputs`, `error_codes` (and any API notes) |
| `open_questions` | string[] | Unresolved items |
| `risks` | string[] | Residual risks |
| `dod_self_check` | checklist | Producer DoD before marking `ready` |

Optional: `contract_in` / `contract_out` as explicit I/O blocks (aliases of `contract.inputs` / `contract.outputs`).

---

## Status grammar (handoff only)

| Status | Meaning |
|--------|---------|
| `ready` | Contract is complete enough for `to_role` to implement or ack; **not** “security clean” |
| `blocked` | Producer cannot finish; `blocked_by` must explain |
| `needs_decision` | Product/KD/human decision required before work continues |

**Never** overload `status: ready` to mean “passed G-SEC” or “no open review findings.” Use `review_file` for that.

---

## Markdown template

```markdown
# Handoff

- schema_version: 1
- from_role: catalog
- to_role: mobile
- task_id: T12
- status: ready
- writer_role: catalog
- single_writer: true
- owns_paths:
  - supabase/functions/catalog-resolve/index.ts
- gates_required: []
- acceptance_criteria:
  - [ ] Client handles new miss reason code X
  - [ ] Offline cascade still falls through to RPC
- blocked_by: []
- related_wiki:
  - 카탈로그-resolve-cascade
  - 모바일-FSD
- kd_refs:
  - KD20
- contract:
  - summary: Added miss reason code `source_rate_limited` from Edge resolve
  - inputs: barcode string, optional locale
  - outputs: product DTO | miss envelope with reason code
  - error_codes:
    - source_rate_limited
    - not_found
- contract_in: (optional explicit)
  - barcode: string
- contract_out: (optional explicit)
  - product | miss
- open_questions: []
- risks:
  - Client older builds ignore unknown miss codes (treat as generic miss)
- dod_self_check:
  - [ ] Adapter tests pass for new code path
  - [ ] No secrets logged
  - [ ] hard-constraints self-check done
```

---

## YAML frontmatter alternative

Agents may use YAML frontmatter + markdown body if preferred; fields remain the same:

```yaml
---
schema_version: 1
from_role: trust
to_role: mobile
task_id: T40
status: ready
writer_role: trust
single_writer: true
owns_paths:
  - apps/mobile/src/widgets/trust-badge/**
gates_required:
  - G-TRUST
  - G-QA
acceptance_criteria:
  - Product detail hosts badge without inventing Possible-tier push
blocked_by: []
related_wiki:
  - Trust-Watch
kd_refs:
  - KD23
  - KD25
risks: []
---

## Contract

- summary: ...
- inputs: ...
- outputs: ...
- error_codes: ...

## Open questions

- ...
```

---

## Task card fields (parent → implementer)

Parent orchestrator task cards align with handoffs:

```text
task_id, title, role_id, writer_role, owns_paths[], acceptance_criteria[],
gates_required[], blocked_by[], must_read_wiki[], related_kd[]
```

Handoffs are emitted **after** implement work when cross-role contracts change; task cards are emitted **before** spawn.

---

## Path / naming

```text
.agent/handoffs/
  20260805T143000Z-catalog-to-mobile.md
  20260805T150000Z-trust-to-supabase.md
```

- Directory is **gitignored** (see root `.gitignore`).
- `.agent/` ≠ `.agents/skills/` — see `.agent/README.md`.
- PII: use synthetic fixtures only in handoff examples.

---

## Worked example (dual artifacts)

1. Parent assigns T12, `writer_role: catalog`.
2. Catalog implements + writes `summary_file`.
3. Catalog → mobile **handoff** with `status: ready` and error codes.
4. Parent runs **G-SEC** into `review_file` (Status: open findings) — separate file/grammar.
5. Fix leaf updates code and marks findings `fixed` + `Response`.
6. Mobile implements against handoff contract; G-QA on device checklist.

---

## Related

- `review-status-grammar.md` — gate findings
- `role-catalog.md` — role_id values and owns matrix
- `hard-constraints.md` — non-negotiables to self-check before `ready`
