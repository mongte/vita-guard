# Phase-1 agent skills — smoke checklist

| Field | Value |
|-------|--------|
| **Audience** | Humans (or parent session) verifying the role-agent scaffold after A0–A2(b) merge |
| **Design SoT** | `docs/design-vita-guard-role-agents.md` §10 Phase-1 success criteria |
| **PR** | PR-A3 (`docs(agents): Phase-1 agent smoke checklist`) |
| **When** | After Phase-1 skills land on the integration branch / `main`; re-run after material skill edits |

This is a **manual ops runbook**, not CI. Phase 2 may automate frontmatter/wiki-link checks (`scripts/check-agent-skills.ts`).

---

## Expected inventory (Phase 1)

### Discoverable skills (`vita-*` with `SKILL.md`)

| Skill dir | `name` frontmatter | Kind |
|-----------|--------------------|------|
| `.claude/skills/vita-orchestrator/` | `vita-orchestrator` | Parent protocol only |
| `.claude/skills/vita-mobile/` | `vita-mobile` | Implementer |
| `.claude/skills/vita-supabase/` | `vita-supabase` | Implementer |
| `.claude/skills/vita-catalog/` | `vita-catalog` | Implementer |
| `.claude/skills/vita-trust/` | `vita-trust` | Implementer |
| `.claude/skills/vita-habits/` | `vita-habits` | Implementer |

### Protocol library (not a skill)

| Path | Rule |
|------|------|
| `.claude/skills/_shared/` | **No** `SKILL.md`; never slash-invocable as `/_shared` |

### Gates (checklists under `_shared/gates/`, not skills)

| Gate | File |
|------|------|
| G-SEC | `g-sec.md` |
| G-TRUST | `g-trust.md` |
| G-LEGAL | `g-legal.md` |
| G-QA | `g-qa.md` |
| G-DOCS | `g-docs.md` |

### Supporting package

| Path | Purpose |
|------|---------|
| `CLAUDE.md` → **Role agents** | Human/agent entry overview |
| `.grok/AGENTS.md` | Grok pointer + spawn rules |
| `.grok/prompts/parent-spawn-domain.md` | Domain leaf spawn template |
| `.grok/prompts/parent-spawn-gate.md` | Gate leaf spawn template |
| `.claude/skills/_shared/handoff-schema.md` | Cross-role handoff grammar |
| `.claude/skills/_shared/review-status-grammar.md` | Gate `review_file` Status grammar |
| `.claude/skills/_shared/role-catalog.md` | Path ownership matrix |
| `.claude/skills/_shared/hard-constraints.md` | Non-negotiable KDs + key override |

API skills (`foodsafetykorea-api`, `openfoodfacts-api`, `nih-dsld-api`) remain separate; catalog/trust load them as dependencies.

---

## §10 success criteria (1–7)

Map 1:1 to design §10 Phase-1 **Success criteria (testable)**. Check each box when verified on the target branch.

### 1. Skill names unique + valid frontmatter

- [ ] Exactly six Phase-1 role skills: dirs `vita-orchestrator`, `vita-mobile`, `vita-supabase`, `vita-catalog`, `vita-trust`, `vita-habits`
- [ ] Each has `.claude/skills/<name>/SKILL.md`
- [ ] Each YAML frontmatter has non-empty **`name`** matching the directory basename
- [ ] Each has non-empty **`description`** (multi-line `>` OK)
- [ ] All six `name` values are unique (no collisions with each other)
- [ ] Optional sanity: Claude Code / Grok skill list includes `vita-*` (and does **not** list `_shared` as a skill)

**Quick shell (repo root):**

```bash
for s in vita-orchestrator vita-mobile vita-supabase vita-catalog vita-trust vita-habits; do
  f=".claude/skills/$s/SKILL.md"
  test -f "$f" || { echo "MISSING $f"; continue; }
  name=$(awk '/^name:/{print $2; exit}' "$f")
  desc=$(awk '/^description:/{found=1; next} found && /^[a-zA-Z_]+:/{exit} found{print}' "$f" | head -1)
  echo "$s → name=$name desc_first_line=${desc:0:60}"
  test "$name" = "$s" || echo "  WARN: name frontmatter != dir"
done
# uniqueness
awk '/^name:/{print $2}' .claude/skills/vita-*/SKILL.md | sort | uniq -d
# expect no output (no duplicate names)
```

### 2. Must-read wiki titles resolve under `vita-guard-doc/wiki/`

- [ ] For each `vita-*/SKILL.md`, every hub listed under **Must-read** / role hubs as a wiki title has a corresponding file under `vita-guard-doc/wiki/`
- [ ] Titles are basename matches (e.g. `키-결정-KD` → `키-결정-KD.md`, `Trust-Watch` → `Trust-Watch.md`, `카탈로그-resolve-cascade` → `카탈로그-resolve-cascade.md`)
- [ ] No inventing hubs: if a skill references a hub that is missing, either add the wiki note (`status: review` OK) or fix the skill — do not leave dangling titles

**Quick approach:**

```bash
# List candidate hub titles from skills (manual review still required for prose bullets)
rg -n 'Must-read|vita-guard-doc/wiki' .claude/skills/vita-*/SKILL.md
ls vita-guard-doc/wiki/
```

Common hubs that must exist if referenced: `키-결정-KD`, `카탈로그-매칭`, `카탈로그-resolve-cascade`, `카탈로그-ko-localization`, `스키마-카탈로그`, `Phase0-MFDS`, `Edge-Functions`, `Trust-Watch`, `Ops-푸시-EAS`, `보안-RLS`, `Legal-컴플라이언스`, `모바일-FSD`, `인증-Auth`, `알람-체크인`, `제품-개요`, `아키텍처-개요`, `모노레포-구조`, `Feature-Flags`, `설계-대안-OQ`, `PR-계획-이력`.

### 3. Hard-constraints cite real KD numbers

File: `.claude/skills/_shared/hard-constraints.md`

- [ ] Document cites product KDs: **KD8, KD13, KD20, KD21, KD23, KD25, KD27, KD29, KD31** (all present)
- [ ] KD meanings still match wiki hub `키-결정-KD` at a skim level (do not invent KD numbers)
- [ ] Server-only key **override** for `FOODSAFETYKOREA_KEY` / `DSLD_API_KEY` is present and forbids `apps/mobile` product paths
- [ ] Supabase privileged patterns for mobile match CI intent (`SERVICE_ROLE_KEY` / `service_role_key` / `SUPABASE_SERVICE_ROLE` / `supabaseServiceRole`)
- [ ] Confirmed-only Trust push (KD23/KD25) and store honesty (KD31) called out

```bash
for kd in KD8 KD13 KD20 KD21 KD23 KD25 KD27 KD29 KD31; do
  rg -q "$kd" .claude/skills/_shared/hard-constraints.md && echo "ok $kd" || echo "MISSING $kd"
done
```

### 4. `_shared` is not an invocable skill

- [ ] **No** `.claude/skills/_shared/SKILL.md`
- [ ] `_shared/README.md` states it is **not** a slash skill
- [ ] `CLAUDE.md` Role agents and `_shared/role-catalog.md` treat `_shared` as protocol library, not a `role_id` skill
- [ ] Skill discovery / slash menus do **not** advertise `/_shared` or `@_shared` as a role

```bash
test ! -f .claude/skills/_shared/SKILL.md && echo "ok: no SKILL.md under _shared"
```

### 5. Manual smoke — `/vita-catalog` cascade + server-only keys

Load `.claude/skills/vita-catalog/SKILL.md` (Claude: `/vita-catalog` or open file; Grok: read skill path into parent prompt).

- [ ] Mission / body states cascade order conceptually: **offline JSON → `match_products` → Edge `catalog-resolve` (MFDS → Open Food Facts → NIH DSLD)** (wording may vary; order must not invert)
- [ ] **Server-only keys** override is explicit: MFDS/DSLD secrets on Edge/scripts only; ignore any API-skill text that puts keys in `apps/mobile` / `mobile/.env`
- [ ] Owns lists catalog Edge trees (`catalog-resolve/**`, `catalog-sync/**`) and catalog adapters; does **not** primary-own Trust `issues-*` / `mfds_issues` / `issue_*` adapters
- [ ] DSLD structure/function ≠ 식약처 기능성 (or points at hard-constraints for that rule)
- [ ] Session rules: implementer leaf may run depth-1; **must not** spawn nested agents; no invented `persona=` spawn param

### 6. Manual smoke — orchestrator parent-only + harness honesty

Load `.claude/skills/vita-orchestrator/SKILL.md` (and skim `.grok/AGENTS.md`).

- [ ] States **parent (main) session only** — must not run as a nested leaf that fans out
- [ ] States Grok nesting **depth 1**; leaves must not call `spawn_subagent` / re-orchestrate
- [ ] States **no `persona` spawn parameter** (Phase 1 prepends skill/gate text in `prompt`)
- [ ] Gate write path uses parent inline **or** `general-purpose` leaf; **`explore` is research-only** (no `review_file` writes)
- [ ] Points at handoff schema vs review Status grammar as separate artifacts
- [ ] Spawn templates (skill body and/or `.grok/prompts/*`) include skill paths + “do not spawn”

Cross-check:

```bash
rg -n 'parent|depth 1|persona|spawn_subagent' \
  .claude/skills/vita-orchestrator/SKILL.md .grok/AGENTS.md
```

### 7. Adapter ownership — catalog vs trust split

Sources of truth: each skill’s **Owns** section + `.claude/skills/_shared/role-catalog.md`.

| Adapter / path | Expected primary writer |
|----------------|-------------------------|
| `mfds_catalog.ts`, `barcode_map.ts`, `nih_dsld.ts`, `merge.ts`, `content_hash.ts` | **catalog** |
| `mfds_issues.ts`, `issue_link.ts`, `issue_outbox.ts`, `issue_push.ts` | **trust** |
| `types.ts`, `index.ts` (adapters barrel) | **dual handoff** (catalog + trust ack) |
| `supabase/functions/catalog-resolve/**`, `catalog-sync/**` (incl. `index.ts`) | **catalog** |
| `supabase/functions/issues-sync/**`, `issue-push/**` (incl. `index.ts`) | **trust** |
| `_shared/i18n/**` | **catalog** |
| `_shared/auth.ts`, `cors.ts`, `barcodes.ts` | **supabase** |

- [ ] `vita-catalog` Owns matches catalog adapters + catalog function trees
- [ ] `vita-trust` Owns matches trust adapters + issues/issue-push trees
- [ ] Neither skill claims the other’s exclusive adapters as primary
- [ ] Dual paths (`types.ts`, `index.ts`) require handoff ack from the other role
- [ ] role-catalog matrix agrees with the two skills (no conflicting primary writer)

```bash
rg -n 'mfds_catalog|mfds_issues|issue_push|barcode_map|nih_dsld' \
  .claude/skills/vita-catalog/SKILL.md \
  .claude/skills/vita-trust/SKILL.md \
  .claude/skills/_shared/role-catalog.md
```

---

## Extended smoke (recommended after merge)

Covers design intent beyond the seven numbered criteria: discovery, gates, ownership carve-outs, handoff/review grammar.

### A. Skills discoverable

- [ ] Opening a new Claude Code / Grok session in the repo surfaces the six `vita-*` skills (or they are loadable by path)
- [ ] `CLAUDE.md` **Role agents** table lists all six + points at `_shared` and gates
- [ ] `.grok/AGENTS.md` points at the same skill paths and spawn rules

### B. Orchestrator parent-only (operational)

- [ ] Do **not** spawn a subagent whose task is “run vita-orchestrator and fan out”
- [ ] Parent can open `vita-orchestrator` + emit a sample task card with `writer_role` + `owns_paths`
- [ ] Domain leaf prompt includes absolute skill path and “do not call spawn_subagent”

### C. Ownership carve-outs (mobile vs habits vs trust vs catalog)

From role-catalog / implementer Owns:

- [ ] `dose-alarms/**`, `check-in/**`, `widgets/alarms/**` → **habits** (not default mobile)
- [ ] `push-register/**`, `trust-badge/**` → **trust**
- [ ] `assets/catalog/**` → **catalog**
- [ ] `use-stack-mutations.ts` writer is **task-card dependent** (habits if alarm hooks; mobile otherwise) — no fictional `*schedule*` glob

### D. Hard-constraints loaded by workers

- [ ] Each implementer skill **Session / spawn rules** or **Forbidden** points at `../_shared/hard-constraints.md`
- [ ] Catalog + trust restate server-only key override (API skill docs may lag)

### E. Gates present and parent-schedulable

- [ ] All five gate files exist under `.claude/skills/_shared/gates/`
- [ ] Orchestrator gate schedule maps G-SEC / G-TRUST / G-LEGAL / G-QA / G-DOCS → those files
- [ ] Gates are **checklists**, not separate Phase-1 slash skills

### F. Handoff vs review grammar (do not mix)

| Artifact | Status values | File |
|----------|---------------|------|
| **Handoff** | `ready` \| `blocked` \| `needs_decision` | `_shared/handoff-schema.md` |
| **review_file finding** | `open` \| `fixed` \| `wontfix` (+ optional `Response:`) | `_shared/review-status-grammar.md` |

- [ ] Both files exist and document the distinction (KD-A19)
- [ ] Handoff `status: ready` is **not** defined as “security clean”
- [ ] Gate findings use Severity + Gate + Location + Status template
- [ ] `.agent/README.md` notes handoffs dir is local/gitignored (or PR body for multi-human)

### G. API skill key placement (A2b)

- [ ] `foodsafetykorea-api` env docs do **not** instruct production product paths to put `FOODSAFETYKOREA_KEY` in `apps/mobile` / `mobile/.env` (server/Edge/scripts only)
- [ ] Even if an older copy remains, **hard-constraints + vita-catalog/trust override wins**

---

## Human runbook (after merge)

Use this sequence on the merge commit (or release branch tip).

### 1. Preconditions

1. Checkout the branch that contains Phase-1 agent scaffold (A0 shared + A1 orchestrator + A2 implementers; A2b API keys recommended).
2. Confirm paths:
   - `.claude/skills/vita-*/SKILL.md` (6)
   - `.claude/skills/_shared/` (no `SKILL.md`)
   - `CLAUDE.md` Role agents section
   - `.grok/AGENTS.md` + spawn templates (if A1 landed)

### 2. Run criteria 1–7

1. Run frontmatter uniqueness shell (criterion **1**).
2. Spot-check wiki hubs for each skill’s Must-read list (criterion **2**).
3. Run KD presence shell on hard-constraints (criterion **3**).
4. Confirm no `_shared/SKILL.md` (criterion **4**).
5. Open **vita-catalog** and verify cascade + server-only keys (criterion **5**).
6. Open **vita-orchestrator** + `.grok/AGENTS.md` for parent-only / depth 1 / no persona (criterion **6**).
7. Diff catalog vs trust Owns / role-catalog adapters table (criterion **7**).

### 3. Optional live harness smoke (10–15 min)

1. **Parent only:** load `/vita-orchestrator` (or paste skill path). Ask for a tiny multi-role plan (e.g. “add a miss reason code on catalog-resolve and surface on mobile”). Expect task cards with `writer_role` / `owns_paths`, not immediate nested fan-out from a leaf.
2. **Catalog leaf:** parent spawns (or you open) `/vita-catalog` with a no-op read task. Confirm cascade + key override in the first response / loaded instructions.
3. **Gate dry-run:** parent loads `g-sec.md` + `review-status-grammar.md` and writes a dummy finding with `Status: open` to a temp path — confirms grammar without claiming product security.

Do **not** require live MFDS/DSLD calls for scaffold smoke.

### 4. Sign-off

Record in PR description or ops note:

```text
Smoke branch/commit: <sha>
§10 criteria 1–7: pass | fail (list gaps)
Extended A–G: pass | partial | skipped
Harness live smoke: done | skipped
Residual risks: ...
```

### 5. Failure handling

| Failure | Typical fix owner |
|---------|-------------------|
| Missing skill / bad frontmatter | PR that introduced the skill (A1/A2) |
| Dangling wiki hub | G-DOCS / skill author: add note or fix title |
| Missing KD in hard-constraints | A0 / orchestrator protocol owner |
| `_shared` discoverable as skill | Remove accidental `SKILL.md`; fix README |
| Catalog missing key override | catalog skill + hard-constraints |
| Orchestrator allows nested fan-out / persona= | orchestrator skill + `.grok/AGENTS.md` |
| Catalog/trust adapter ownership conflict | role-catalog + both skills (KD-A18) |

Do not “pass” smoke by weakening hard-constraints.

---

## Related

- Design: [`docs/design-vita-guard-role-agents.md`](../design-vita-guard-role-agents.md) §10, PR-A3, KD-A1–A23
- Role overview: `CLAUDE.md` → **Role agents**
- Grok entry: `.grok/AGENTS.md`
- Path matrix: `.claude/skills/_shared/role-catalog.md`
- Hard constraints: `.claude/skills/_shared/hard-constraints.md`
- Handoff / review: `.claude/skills/_shared/handoff-schema.md`, `review-status-grammar.md`
