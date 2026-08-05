# Review Status grammar (gate / code-review findings)

**Purpose:** Gate and code-review **findings** in a `review_file`.  
**Not** the same as handoff `status: ready|blocked|needs_decision`.

Aligned with Grok bundled implementer/reviewer persona I/O patterns; Phase 1 attaches this grammar by **prompt**, not by `spawn_subagent(persona=…)` (that param does not exist).

Design ref: `docs/design-vita-guard-role-agents.md` §5.3, KD-A10, KD-A19, KD-A23.

---

## When to use which artifact

| Artifact | Status grammar | Use for |
|----------|----------------|---------|
| **handoff** | `ready` \| `blocked` \| `needs_decision` | Cross-role API/path contracts |
| **summary_file** | Freeform + DoD checklist | Implementer completion narrative |
| **review_file** | Per-finding **`Status: open \| fixed \| wontfix`** + optional **`Response:`** | G-SEC / G-TRUST / G-LEGAL / G-QA / G-DOCS / code-review |

**Never** use handoff `ready` to mean “security clean.”

---

## Finding template

```markdown
## Finding N: <short title>
- **Severity**: critical | high | medium | low | informational
- **Gate**: G-SEC | G-TRUST | G-LEGAL | G-QA | G-DOCS | code-review
- **Location**: path:line (or path + symbol)
- **Description**: what is wrong and why it matters
- **Suggestion**: concrete fix direction
- **Status**: open
```

After implementer pass:

```markdown
- **Status**: fixed
- **Response**: <what changed, PR/commit or file refs>
```

Or:

```markdown
- **Status**: wontfix
- **Response**: <why; residual risk; who approved if required>
```

---

## Status values (review only)

| Status | Who sets | Meaning |
|--------|----------|---------|
| `open` | Reviewer / gate pass | Still needs action (or triage) |
| `fixed` | Implementer (or parent after verify) | Addressed in code/docs; Response explains how |
| `wontfix` | Implementer + accept risk | Explicit non-fix; Response required; CRITICAL/HIGH need human ack |

### Gate blockers (parent)

| Gate | Typical block if |
|------|------------------|
| G-SEC | Any **CRITICAL** or **HIGH** still `Status: open` |
| G-TRUST | Possible-tier push path; KD31 violations open |
| G-LEGAL | Unreviewed claim language open |
| G-QA | Failed CRITICAL checklist items open |
| G-DOCS | Required hubs not updated / unacked `status: review` open |

Parent re-runs the gate leaf until no blocking open findings remain.

---

## Review file header

```markdown
# Review: <gate or topic>
- task_id: T12
- gate: G-SEC
- reviewer_role: parent | general-purpose leaf
- base_ref: <branch or commit>
- created: 2026-08-05T15:00:00Z
- summary: <1–3 sentences>

## Findings

## Finding 1: ...
```

---

## Example issues

### Example A — G-SEC (service_role pattern)

```markdown
## Finding 1: service_role identifier under apps/mobile
- **Severity**: critical
- **Gate**: G-SEC
- **Location**: apps/mobile/src/shared/api/supabase.ts:12
- **Description**: File references SUPABASE_SERVICE_ROLE_KEY. Client must never hold service-role secret material. CI greps SERVICE_ROLE_KEY|service_role_key|SUPABASE_SERVICE_ROLE|supabaseServiceRole under apps/mobile.
- **Suggestion**: Remove identifier; use anon key + user session + RPC only.
- **Status**: open
```

Implementer response:

```markdown
- **Status**: fixed
- **Response**: Removed service role env usage; client now uses public anon key only. Verified `rg` clean under apps/mobile for CI patterns.
```

### Example B — G-TRUST (Possible push)

```markdown
## Finding 2: Possible-tier enqueue for remote push
- **Severity**: critical
- **Gate**: G-TRUST
- **Location**: supabase/functions/issue-push/index.ts:88
- **Description**: Outbox claim includes link_tier Possible. KD23/KD25 require Confirmed-only remote push.
- **Suggestion**: Filter eligibility to Confirmed; leave Possible for in-app Trust UI only.
- **Status**: open
```

### Example C — G-LEGAL (claim language)

```markdown
## Finding 3: Interaction safety score copy
- **Severity**: high
- **Gate**: G-LEGAL
- **Location**: apps/mobile/src/features/product-detail/ui/SafetyBanner.tsx:40
- **Description**: UI string implies drug-interaction safety scoring. Product is not a medical device (KD13).
- **Suggestion**: Replace with non-diagnostic Trust/source attribution copy; run G-LEGAL on final strings.
- **Status**: open
```

### Example D — wontfix (with risk)

```markdown
## Finding 4: Missing unit test for rare miss code
- **Severity**: low
- **Gate**: G-QA
- **Location**: scripts/test-adapters.ts
- **Description**: New miss code lacks dedicated adapter fixture.
- **Suggestion**: Add fixture in follow-up.
- **Status**: wontfix
- **Response**: Covered by integration path in catalog-resolve manual smoke; tracked as follow-up issue #N. Residual: regression if Edge mapping drifts. Parent accepted for this PR.
```

---

## How gates write review_file (capability-accurate)

1. Optional pre-gate: parent may spawn `subagent_type: explore` for **read-only** evidence (no file writes).
2. Gate write: parent **inline** or depth-1 `general-purpose` leaf loads `gates/g-*.md` + this grammar and **writes** `review_file`.
3. **Never** use `explore` to write `review_file`.
4. Fix leaf: `general-purpose` with same `review_file` path; update Status + Response; do not spawn further agents.

---

## Related

- `handoff-schema.md` — contracts only
- `gates/*.md` — checklists that produce findings
- `.grok/prompts/parent-spawn-gate.md` (PR-A1) — spawn template
