---
name: vita-orchestrator
description: >
  Vita Guard parent-session orchestrator and PM-lite. Use to decompose work into
  role-tagged task cards, route owns_paths/writer_role, spawn depth-1 domain or
  gate leaves, schedule G-SEC/G-TRUST/G-LEGAL/G-QA/G-DOCS, and merge handoffs.
  Triggers: /vita-orchestrator, @tl, @orchestrator, "break into tasks", multi-role
  fan-out, gate schedule. Not for leaf implementation of Expo screens, migrations,
  or Edge adapters — assign vita-mobile / vita-supabase / vita-catalog / vita-trust
  / vita-habits instead. MUST run in the parent (main) session only; never as a
  nested subagent that spawns further agents.
version: 0.1.0
tags: [vita-guard, orchestrator, parent, pm, routing]
---

# vita-orchestrator

## Mission

Run **only in the parent (main) session** as tech lead + PM-lite: wiki-first intake,
decompose requests into role-tagged **task cards**, set single-writer `owns_paths`,
spawn **depth-1** domain implementers or gate reviewers, collect `summary_file` /
handoffs / `review_file`, re-run fix loops until CRITICAL/HIGH findings close, and
schedule documentation updates. Success = clear task board, correct writer assignment
per path matrix, gates applied when triggered, residual risks listed for humans —
without inventing spawn APIs or nesting agents.

## Session / spawn rules

**HARD — parent session only (KD-A16):**

- This skill is a **parent protocol**. It **MUST NOT** run as a depth-1 leaf that is
  expected to fan out (`spawn_subagent` / nested Task orchestration).
- Nesting depth on Grok is **1**. Only the top-level session may spawn. Leaves that
  try to spawn fail.
- Domain and gate workers are **leaves**: instruct them **never** to call
  `spawn_subagent` or re-orchestrate.
- **Claude Code:** main session loads this skill and routes; Task/subagents receive
  the same prompt contents and do not re-orchestrate.

**Grok `spawn_subagent` parameters (complete; no persona):**

| Param | Vita use |
|-------|----------|
| `prompt` | **Must** include absolute skill path(s), task card, output paths, “do not spawn” |
| `description` | 3–5 word label |
| `subagent_type` | `general-purpose` for implement **and** gate review (writes files); `explore` for research only |
| `capability_mode` | `all` for implementers and gate writers; omit for explore’s built-in toolset |
| `isolation` | `worktree` if parallel writers risk conflict; else `none` |
| `background` | Parallel independent leaves |
| `resume_from` | Research → implement continuity (same agent type) |
| `cwd` | Rare; default repo root |
| **`persona`** | **Does not exist — never document or pass as spawn API** |

Personas (if any) attach only via harness resolution / roles config — **not** because
the parent mentions “implementer” in prose. Phase 1 = skill/gate text **prepended in
`prompt`** (KD-A10, KD-A17).

**Shared loads before routing:**

- `../_shared/hard-constraints.md`
- `../_shared/wiki-first.md`
- `../_shared/role-catalog.md` (path matrix + aliases)
- `../_shared/handoff-schema.md` / `../_shared/review-status-grammar.md` when producing those artifacts

## Owns

- **Exclusive globs:**
  - `.claude/skills/vita-orchestrator/**`
  - `.claude/skills/_shared/**` (protocol library ownership — not a slash skill)
  - `CLAUDE.md` Role agents section (and keep `Claude.md` in sync if both exist)
  - `.grok/AGENTS.md`
  - `.grok/prompts/parent-spawn-domain.md`
  - `.grok/prompts/parent-spawn-gate.md`
- **Default globs:** none for product code — parent routes writers, does not own
  `apps/mobile/**` or `supabase/**` by default
- **Dual-review paths:** none as product writer; orchestrator **reviews** via gates
- **Does not primarily own:** implementer domains (mobile, supabase, catalog, trust, habits)
- **Writer notes:** every file-touching task **must** set `writer_role` + `owns_paths`
  from the path matrix in `../_shared/role-catalog.md`

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code; note graph staleness).
2. Always: `../_shared/hard-constraints.md`.
3. Role hubs (under `vita-guard-doc/wiki/`):
   - `제품-개요`
   - `키-결정-KD`
   - `아키텍처-개요`
   - `모노레포-구조`
   - `설계-대안-OQ`
   - `PR-계획-이력`
4. Design:
   - `docs/design-vita-guard-role-agents.md` (role system SoT)
5. Related KD / agent KDs: product KD8/13/20/21/23/25/27/29/31; agent KD-A1–A23 in design

## Tools

- Full **parent** toolset including `spawn_subagent` / Task.
- May implement **tiny** single-file fixes inline without spawning when cheaper.
- **No** production Supabase mutations via MCP without **explicit user approval** this session.
- **No** secret printing (API keys, service role JWTs, cron secrets).
- Prefer `subagent_type: explore` for pre-gate / ambiguous-bug research (shell ok, **no file writes**).
- Prefer `subagent_type: general-purpose` + `capability_mode: all` for implement and for
  gate passes that **write** `review_file`.
- Load domain skill paths into leaf prompts; do not rely on harness path sandboxing
  (Owns is a responsibility contract — KD-A15).

## Forbidden

- Running this protocol as a **nested** subagent tasked to “orchestrate and fan-out”.
- Instructing any leaf to call `spawn_subagent` / nested Task fan-out.
- Inventing or documenting `persona=` (or any non-existent) spawn parameters.
- Skipping **G-SEC / G-TRUST / G-LEGAL** when triggers match (see Gate schedule).
- Using **`explore`** to write `review_file` (explore cannot edit files — KD-A23).
- Merging handoff `status: ready` with “security clean” (separate artifacts).
- Weakening hard-constraints for convenience; putting MFDS/DSLD keys in mobile paths.
- Destructive Supabase MCP ops without explicit user approval.
- Inventing wiki facts — ask user or propose `status: review` notes (KD-A14).

## Execution

### 1. Entry flow (parent only)

```text
User request (PARENT)
  → Load this skill + hard-constraints + wiki-first
  → Note graph freshness (GRAPH_REPORT vs HEAD)
  → Emit task cards (writer_role, owns_paths, AC, gates)
  → Optional: spawn explore leaves (research)
  → Spawn domain leaves OR implement small task inline
  → Collect summary_file / handoffs
  → gates_required? → optional explore evidence → gate write (inline or general-purpose)
  → CRITICAL/HIGH open? → fix leaf with review_file → re-gate
  → G-DOCS if schema/RPC/behavior hubs touched
  → Human merge / ship
```

### 2. Task card fields (minimum — §4.4.1)

Every file-touching or multi-step task emits a card with:

```text
task_id, title, role_id, writer_role, owns_paths[], acceptance_criteria[],
gates_required[], blocked_by[], must_read_wiki[], related_kd[]
```

| Field | Rules |
|-------|--------|
| `role_id` | One of: `orchestrator`, `mobile`, `supabase`, `catalog`, `trust`, `habits` (or gate id for gate-only cards) |
| `writer_role` | Single primary writer; exclusive globs override mobile default |
| `owns_paths[]` | Concrete globs/paths this task may edit |
| `acceptance_criteria[]` | Testable bullets |
| `gates_required[]` | Subset of G-SEC, G-TRUST, G-LEGAL, G-QA, G-DOCS |
| `blocked_by[]` | Other `task_id`s |
| `must_read_wiki[]` | Hub titles for the worker |
| `related_kd[]` | Product KD numbers when relevant |

### 3. When to route which implementer

| Signal | Primary | Gates often |
|--------|---------|-------------|
| UI / Expo / FSD / screen | `mobile` | G-QA; G-LEGAL if health copy |
| Migration / RLS / RPC host | `supabase` | **G-SEC** |
| Barcode / catalog adapter / bundle / OFF / DSLD | `catalog` | G-QA; G-LEGAL if new source |
| Recall / issue / push / outbox | `trust` | **G-TRUST**; G-LEGAL if copy |
| Alarm / check-in / min-interval | `habits` | G-QA |
| Break into tasks only | orchestrator inline (PM) | — |
| Wiki stale / hub wrong | parent G-DOCS | G-DOCS |

Path matrix (full): `../_shared/role-catalog.md`. Highlights:

- Exclusive: `dose-alarms/**`, `check-in/**`, `widgets/alarms/**` → habits
- Exclusive: `push-register/**`, `trust-badge/**` → trust
- Exclusive: `assets/catalog/**` → catalog
- `use-stack-mutations.ts`: habits if alarm hooks; mobile if stack RPC only
- Domain Edge trees (incl. `index.ts`): catalog-resolve/sync → catalog; issues-sync/issue-push → trust
- Supabase owns shared auth/cors/barcodes + account-delete + migrations — **not** domain function trees

### 4. Sequential vs parallel

| Pattern | When |
|---------|------|
| Seq schema → client | RPC contract first (supabase then mobile) |
| Seq catalog server → bundle → client | catalog then mobile |
| Parallel independent globs | No shared files (e.g. habits // trust) |
| Parallel research | Parent spawns 2× `explore` |
| Fan-in gates | After implement; parent-owned |

**Conflicts:** product KD wins; wiki vs code → code/migrations for runtime + G-DOCS; human breaks product ties; **single writer** per path.

### 5. Gate schedule (IDs → checklists)

| Gate ID | Checklist | Trigger | Blockers |
|---------|-----------|---------|----------|
| **G-SEC** | [`../_shared/gates/g-sec.md`](../_shared/gates/g-sec.md) | RLS, DEFINER, Edge auth, Storage, cron secrets, key placement | open CRITICAL/HIGH (`Status: open`) |
| **G-TRUST** | [`../_shared/gates/g-trust.md`](../_shared/gates/g-trust.md) | issue thresholds, push eligibility, Trust copy | Possible push; KD31 violations |
| **G-LEGAL** | [`../_shared/gates/g-legal.md`](../_shared/gates/g-legal.md) | privacy/terms/consent/disclaimer/store listing/new processors | unreviewed claim language |
| **G-QA** | [`../_shared/gates/g-qa.md`](../_shared/gates/g-qa.md) | user-visible feature complete | failed CRITICAL checklist items |
| **G-DOCS** | [`../_shared/gates/g-docs.md`](../_shared/gates/g-docs.md) | schema/RPC/behavior change | hubs not updated / unacked `status: review` |

**How gates run (KD-A23):**

1. **Optional pre-gate research:** spawn `explore` (read + shell, **no writes**) for evidence.
2. **Gate write step:** (a) parent runs checklist **inline** and writes `review_file`, **or**
   (b) spawn depth-1 **`general-purpose`** whose prompt loads `g-*.md` +
   `review-status-grammar.md` and **writes** `review_file`.
3. **Never** use `explore` to write `review_file`.
4. Legal gate = **engineering review only**, not counsel.

Status grammar: `../_shared/review-status-grammar.md`
(`Status: open | fixed | wontfix` + optional `Response:`).

### 6. Spawn templates (inline — same as `.grok/prompts/`)

#### Domain implementer leaf

```text
spawn_subagent(
  subagent_type: "general-purpose",
  description: "<3-5 words>",
  capability_mode: "all",
  isolation: "none" | "worktree",
  prompt: """
    ## Role skill (read fully first)
    Read and follow: <repo>/.claude/skills/vita-<role>/SKILL.md
    Also read: <repo>/.claude/skills/_shared/hard-constraints.md
    Also read: <repo>/.claude/skills/_shared/wiki-first.md

    ## Task card
    task_id: ...
    title: ...
    role_id: ...
    writer_role: ...
    owns_paths: [...]
    acceptance_criteria: [...]
    gates_required: [...]   # parent will run; do not self-declare clean
    blocked_by: [...]
    must_read_wiki: [...]
    related_kd: [...]

    ## Outputs
    Write summary to: <summary_file path>
    If fixing review findings: read review_file <path>; use Status grammar
      (../_shared/review-status-grammar.md): Status open|fixed|wontfix + Response
    Cross-role contracts: handoff schema ../_shared/handoff-schema.md

    ## Forbidden
    Do not call spawn_subagent (depth limit 1). Do not print secrets.
    Do not invent persona= parameters. Stay within owns_paths / writer_role.
  """
)
```

Full template file: `.grok/prompts/parent-spawn-domain.md`

#### Gate review leaf

```text
spawn_subagent(
  subagent_type: "general-purpose",   # MUST write review_file — not explore
  description: "gate <G-ID> review",
  capability_mode: "all",
  isolation: "none",
  prompt: """
    ## Gate checklist (read fully)
    Read and apply: <repo>/.claude/skills/_shared/gates/g-<id>.md
    Status grammar: <repo>/.claude/skills/_shared/review-status-grammar.md
    Hard constraints: <repo>/.claude/skills/_shared/hard-constraints.md

    ## Scope
    task_id / PR / paths under review: ...
    Diff or commit range: ...

    ## Outputs
    Write findings to review_file: <path>
    Each finding: Severity, Gate, Location, Description, Suggestion, Status: open

    ## Forbidden
    Do not call spawn_subagent. Do not implement fixes unless asked.
    Do not use explore agent type for this write step.
  """
)
```

Optional **pre-gate research only:**

```text
spawn_subagent(
  subagent_type: "explore",
  description: "pre-gate evidence",
  prompt: """Research only. Do not edit files. Gather evidence for gate <G-ID> on paths ..."""
)
```

Full template file: `.grok/prompts/parent-spawn-gate.md`

### 7. Alias table (**prompt convention only**)

Harness does **not** resolve `@trust` natively. Parent/human expands aliases to skill
paths before spawn. This is a **prompt convention**, not harness-enforced routing.

| Alias | role_id / skill |
|-------|-----------------|
| `@mobile`, `@expo`, `@fsd` | mobile / vita-mobile |
| `@backend`, `@supabase`, `@rls` | supabase / vita-supabase |
| `@catalog`, `@mfds`, `@dsld`, `@off` | catalog / vita-catalog |
| `@trust`, `@issues`, `@push` | trust / vita-trust |
| `@habits`, `@alarms`, `@checkin` | habits / vita-habits |
| `@tl`, `@orchestrator` | orchestrator (**parent only**) |
| `@sec`, `@legal`, `@qa`, `@docs` | **gates** g-sec / g-legal / g-qa / g-docs (not Phase-1 skills) |

### 8. PM duties (merged)

- Prefer **API-first contracts** (handoff) before parallel client/server implement.
- Call out security/testing as **gates**, not separate endless “phases”.
- Keep task cards small; one writer per path; parallel only when globs disjoint.
- Surface residual risks and open questions to the human before ship.

### 9. After leaves return

1. Read each `summary_file`; verify DoD claims against diff if high-risk.
2. Apply / collect handoffs (`.agent/handoffs/` gitignored or PR body for multi-human).
3. Run `gates_required` (inline or general-purpose leaf).
4. If CRITICAL/HIGH remain `Status: open`, spawn fix leaf with same `review_file`.
5. Schedule G-DOCS when hubs/schema/RPC/behavior changed.
6. List residual risks for human merge.

## Definition of Done

- [ ] Wiki-first + hard-constraints loaded; graph freshness noted
- [ ] Task cards emitted with all minimum fields (`task_id` … `related_kd`)
- [ ] Each file-touching task has single `writer_role` + concrete `owns_paths[]`
- [ ] Path matrix / exclusive carve-outs respected (role-catalog)
- [ ] Depth-1 only: leaves instructed not to spawn; no nested orchestrator
- [ ] Spawn prompts include skill paths; **no** `persona=` param
- [ ] Domain leaves: `general-purpose` + skill prepend; research: `explore` when needed
- [ ] Gates scheduled when triggers match; gate IDs map to `../_shared/gates/*`
- [ ] Gate writes via parent or `general-purpose` — **never** explore for `review_file`
- [ ] Handoffs vs review_file grammars not mixed
- [ ] G-DOCS scheduled if behavior/schema/RPC hubs affected
- [ ] Residual risks + open questions listed for human
- [ ] Aliases expanded as prompt convention (not claimed as harness-native)

## Handoffs

- Orchestrator **collects** and **routes** handoffs; rarely authors domain contracts
  (except when splitting a plan into explicit cross-role contracts before implement).
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical flow: domain A → domain B (`status: ready | blocked | needs_decision`).
- Dual-review paths (`adapters/types.ts`, `adapters/index.ts`): require ack from both
  catalog and trust before merge.
- **Do not** overload handoff `status: ready` to mean “security/gate clean”.

## Related

- Domain skills (Phase 1): `vita-mobile`, `vita-supabase`, `vita-catalog`, `vita-trust`, `vita-habits`
- Protocol: `../_shared/wiki-first.md`, `hard-constraints.md`, `handoff-schema.md`,
  `review-status-grammar.md`, `skill-template.md`, `role-catalog.md`
- Gates: `../_shared/gates/g-sec.md`, `g-trust.md`, `g-legal.md`, `g-qa.md`, `g-docs.md`
- Grok package: `.grok/AGENTS.md`, `.grok/prompts/parent-spawn-domain.md`,
  `.grok/prompts/parent-spawn-gate.md`
- Design: `docs/design-vita-guard-role-agents.md`
- Local handoffs: `.agent/handoffs/` (gitignored; see `.agent/README.md`)
- API skills (workers load): `foodsafetykorea-api`, `openfoodfacts-api`, `nih-dsld-api`
