# Design: Vita Guard Role-Based Multi-Agent System

| Field | Value |
|-------|-------|
| **Status** | Revised draft Rev 2 (N1–N4 ownership/gate fixes) |
| **Date** | 2026-08-05 |
| **Author** | Grok Build (design-doc-writer) |
| **Audience** | Senior engineers, AI-assisted development operators |
| **Repo** | `/Users/mongte/github/vita-guard` |
| **Related** | `CLAUDE.md`, `vita-guard-doc/wiki/`, `graphify-out/`, `.claude/skills/*`, global `~/.claude/skills/*`, `~/.grok/bundled/{personas,roles,agents}/`, `~/.grok/docs/user-guide/{08-skills,16-subagents}.md` |

---

## 1. Overview

Vita Guard is a Korea-first **건강정보 + 습관 가드** app (not a medical device) built as a monorepo:

- **Client:** Expo SDK 54 + Expo Router + FSD-lite (`apps/mobile`)
- **Backend:** Supabase (`fxmxhcyfkokagplitdgi`) — Auth, RLS, RPC, Edge, pg_cron
- **Catalog cascade:** offline JSON → `match_products` → Edge `catalog-resolve` (MFDS → Open Food Facts → NIH DSLD)
- **Product axes:** My Stack (alarms + Model A check-in) + Trust Watch (MFDS issues, Confirmed-only push)
- **Knowledge SoT:** `vita-guard-doc/` wiki + `graphify-out/` (agents must read graph/wiki before bulk code)

Today, coding assistants land as a single generalist context. Global skills exist (`frontend-agent`, `backend-agent`, …) and the repo has **domain API skills** (`.claude/skills/{foodsafetykorea-api,openfoodfacts-api,nih-dsld-api}/`), but there is **no product-scoped role catalog** that maps agents to paths, KD constraints, wiki hubs, forbidden actions, and **orchestration that actually runs on Grok Build** (depth-1 subagents; no `persona=` spawn param).

This design specifies a **role-based multi-agent system** tailored to Vita Guard: git-tracked domain skills, parent-only orchestration, gate checklists, and harness-honest invocation.

---

## 2. Background

### 2.1 Current inventory

| Layer | Location | What exists | Gap for Vita Guard |
|-------|----------|-------------|--------------------|
| Project API skills | `.claude/skills/{foodsafetykorea-api,openfoodfacts-api,nih-dsld-api}/` | MFDS/OFF/DSLD call + mapping | Not full roles; foodsafetykorea docs still teach `mobile/.env` for keys (conflicts with server-only policy) |
| Project Grok config | `.grok/config.toml` | Supabase MCP (broad features) | No project roles/personas/AGENTS.md for Vita routing |
| Project Claude config | `.claude/` | skills only | No `.claude/agents/` |
| Global Claude skills | `~/.claude/skills/` | frontend/backend/pm/qa/fsd/… | Stack-biased (FastAPI/Next) — not Expo/Supabase Vita Guard |
| Grok bundled personas | `~/.grok/bundled/personas/` | implementer, reviewer, security-auditor, test-writer, … | Process I/O contracts; **not** passable on `spawn_subagent` |
| Grok bundled roles | `~/.grok/bundled/roles/` | implementer, reviewer, security-auditor, … | Capability defaults; resolution may layer persona — **project must document how** |
| Grok bundled agents | `~/.grok/bundled/agents/` | explore, plan, general-purpose | Generic; max **nesting depth 1** |
| Knowledge | `vita-guard-doc/wiki/*`, `graphify-out/` | SoT + graph | Agents do not systematically load it |
| CI | `.github/workflows/ci.yml` | Greps `SERVICE_ROLE_KEY\|service_role_key\|SUPABASE_SERVICE_ROLE\|supabaseServiceRole` under `apps/mobile` | Does **not** grep MFDS/DSLD secret env names |

### 2.2 Why generic agents fail here

1. **Legal/product posture** — Confirmed-only push (KD23/KD25/KD31); non-medical claims.
2. **Security model** — RPC-only catalog (KD20); no client service role material; `definer_role` (KD27).
3. **Catalog cascade** — three external systems + offline bundle + rate limits.
4. **Split client/server** — local alarms vs server Trust push (KD8).
5. **Token discipline** — wiki + graphify first (`CLAUDE.md`).
6. **Harness reality** — Grok subagents cannot nest; personas attach via resolution/roles, not spawn params.

### 2.3 Constraints that shape the design

- Artifacts **git-checkable** in monorepo (Claude Code + Grok discovery).
- Prefer **skills** (proven path) over inventing runtimes.
- Avoid **role explosion** — Phase 1 = implementers + orchestrator; gates as checklists.
- Scaffold agent definitions only in delivery PRs — no product features.
- **Orchestration must match Grok docs:** depth 1; no invented spawn APIs.

---

## 3. Goals & Non-Goals

### Goals

| ID | Goal |
|----|------|
| G1 | Vita-specific role catalog: mission, owns (globs), must-read wiki, tools, forbidden, DoD, handoffs |
| G2 | Artifact format that works **today** (skills discovery + honest Grok/Claude invocation tables) |
| G3 | Orchestration: **parent-only** fan-out, depth-1 leaves, gates, conflict rules, graphify-first |
| G4 | Naming / versioning / discovery (`/vita-mobile`, aliases as **prompt convention**) |
| G5 | Thin Phase-1 vs later promotion criteria |
| G6 | PR plan: scaffold definitions + shared templates + minimal Grok package |
| G7 | Hard product constraints + API-skill key-placement override |

### Non-Goals

| ID | Non-Goal |
|----|----------|
| NG1 | Custom multi-agent runtime / durable queue service |
| NG2 | Replacing global `~/.claude/skills/*` wholesale |
| NG3 | Auto-deploy Edge/migrations without human approval |
| NG4 | Legal counsel replacement |
| NG5 | Product feature implementation in scaffolding PRs |
| NG6 | Semantic graphify rebuild requiring API keys for routine agent use |
| NG7 | Harness-level path sandboxing for Owns globs (not available as skill metadata) |

---

## 4. Proposed Design

### 4.1 Architecture: parent orchestrator + depth-1 workers

**Hard rule (Grok):** Only the **top-level / parent session** may call `spawn_subagent`. Nesting depth is **1**. A subagent that tries to spawn fails. Therefore:

- **`vita-orchestrator` protocol runs only in the parent (main) session** — never as a nested subagent tasked to “fan out.”
- Domain work runs as **depth-1** subagents (or inline in parent for small tasks).
- Domain subagents **must not** be instructed to spawn further agents.
- **Claude Code equivalent:** main session loads orchestrator skill and routes; Task/subagents are **leaves**.

```text
┌──────────────────────────────────────────────────────────────────────┐
│  PARENT SESSION ONLY (human + vita-orchestrator skill)               │
│  - Wiki-first → task board → spawn leaves → collect → gates → docs   │
│  - May call spawn_subagent / Task tool                               │
└────────────────────────────┬─────────────────────────────────────────┘
                             │ depth-1 only (no further spawn)
     ┌───────────┬───────────┼───────────┬───────────┐
     ▼           ▼           ▼           ▼           ▼
  mobile      supabase    catalog     trust      habits
  (skill in   (skill in   (skill in   (skill in  (skill in
   prompt)     prompt)     prompt)     prompt)    prompt)
     │           │           │           │           │
     └───────────┴───────────┴─────┬─────┴───────────┘
                                   ▼
                    Parent applies G-SEC / G-TRUST / …
                    using gate checklists + review_file grammar
                                   ▼
                    graphify-out + vita-guard-doc/wiki + code
```

| Layer | Purpose | In-repo Phase 1? |
|-------|---------|------------------|
| **Parent orchestrator** | Route, spawn, gates, merge | `vita-orchestrator` skill + `_shared/` |
| **Domain implementer skills** | Product ownership | `vita-{mobile,supabase,catalog,trust,habits}` |
| **Gate checklists** | Review criteria (not full roles) | `_shared/gates/*.md` |
| **Process Status grammar** | implementer ↔ reviewer findings | `_shared/review-status-grammar.md` (mirrors bundled personas) |
| **Built-in agents** | `explore` / `plan` / `general-purpose` | No change |
| **Grok package (minimal)** | AGENTS.md + parent spawn templates | `.grok/AGENTS.md`, `.grok/prompts/` |

### 4.2 Artifact format decision (Option C — Hybrid, Phase-1-honest)

| Option | Description | Verdict |
|--------|-------------|---------|
| **A** Claude agents only | `.claude/agents/*.md` | Incomplete for Grok; empty today |
| **B** Grok personas/roles only | TOML overlays | Incomplete for Claude Code teammates |
| **C Hybrid (chosen)** | Project **skills** for domain + shared gate docs + **minimal Grok parent templates**; process loop via **prompt-prepended** Status grammar (and optional later roles) | Best fit |

#### What “Hybrid” means in Phase 1 vs later

| Concern | Phase 1 (ship) | Phase 2 (optional) |
|---------|----------------|--------------------|
| Domain knowledge | `.claude/skills/vita-*/SKILL.md` | Same |
| Claude invocation | `/vita-mobile` skill load | Optional `.claude/agents` stubs that say “read skill” |
| Grok domain routing | Description match + **parent pastes skill path into `prompt`** | Optional `.grok/roles/*.toml` with `prompt_file` pointing at skill excerpts |
| Process implement/review | Parent sequential spawns; prompt includes `_shared/review-status-grammar.md` + paths for `summary_file` / `review_file` | Project personas/roles if harness resolution is wired for team |
| `@trust` aliases | **Human/orchestrator prompt convention only** — not harness-native | Same unless slash commands added |

**KD-A1 clarified:** Phase 1 deliverable is **“skills + shared gates + CLAUDE.md + minimal Grok AGENTS/templates.”** It is **not** dual-harness automatic persona composition until Phase 2 roles are proven.

#### Composition that actually works (Grok)

`spawn_subagent` parameters (only): `prompt`, `description`, `subagent_type`, `background`, `capability_mode`, `isolation`, `resume_from`, `cwd`.

**There is no `persona` parameter.** Personas attach only via **subagent resolution / roles** (config or `.grok/roles` + `.grok/personas`), not because the parent mentions “implementer” in prose.

**Phase-1 parent pattern (required):**

```text
spawn_subagent(
  subagent_type: "general-purpose",   # or "explore" for research
  description: "catalog resolve fix",
  capability_mode: "all",             # omit for explore's built-in toolset
  isolation: "none" | "worktree",
  prompt: """
    ## Role skill (read fully first)
    Read and follow: <repo>/.claude/skills/vita-catalog/SKILL.md
    Also read: <repo>/.claude/skills/_shared/hard-constraints.md
    ## Task
    <task card: writer_role, owns_paths, AC, gates_required>
    ## Outputs
    Write summary to: <summary_file path>
    If fixing review findings, read review_file: <path> and use Status grammar
    ## Forbidden
    Do not call spawn_subagent (depth limit). Do not print secrets.
  """
)
```

For a **review gate** pass, parent spawns another depth-1 child whose prompt loads `_shared/gates/g-sec.md` (or legal/qa) + `_shared/review-status-grammar.md` and requires `review_file` output — **without** claiming a persona was selected via API.

#### Canonical layout

```text
vita-guard/
  .claude/
    skills/
      foodsafetykorea-api/          # existing — fix key docs in follow-up
      openfoodfacts-api/            # existing
      nih-dsld-api/                 # existing
      vita-orchestrator/            # NEW — parent-only routing + PM breakdown
      vita-mobile/                  # NEW
      vita-supabase/                # NEW
      vita-catalog/                 # NEW
      vita-trust/                   # NEW
      vita-habits/                  # NEW
      _shared/                      # NOT a skill (no SKILL.md, not slash-invocable)
        README.md                   # "protocol library, not a skill"
        wiki-first.md
        hard-constraints.md
        handoff-schema.md
        review-status-grammar.md    # open|fixed|wontfix + Response
        skill-template.md           # required headings for all vita-* skills
        role-catalog.md
        gates/
          g-sec.md
          g-trust.md
          g-legal.md
          g-qa.md
          g-docs.md
  .grok/
    config.toml                     # existing Supabase MCP
    AGENTS.md                       # NEW Phase 1 — pointer to CLAUDE agents section + spawn rules
    prompts/
      parent-spawn-domain.md        # template for domain leaf prompts
      parent-spawn-gate.md          # template for gate review prompts
  CLAUDE.md                         # extend: Role agents section
  .agent/                           # local only
    README.md                       # explains handoffs vs .agents/skills (different path)
    handoffs/                       # gitignored
  docs/                             # optional later design copy
```

**`_shared/` policy:** Directory under skills tree **without** `SKILL.md` so it is not discovered as a slash skill. Document in `_shared/README.md`. AC: skill name `_shared` must never appear in skill lists. Alternative (if discovery noise appears): move to `.claude/agent-shared/` — Phase 1 keeps `_shared/` for short relative links from skills.

#### Skill frontmatter convention

Load-bearing for harnesses: **`name` + `description`** (trigger phrases). Other fields are **human/registry metadata only** — not enforced by Claude/Grok skill loaders.

```yaml
---
name: vita-mobile
description: >
  Vita Guard Expo/FSD mobile specialist. Use for apps/mobile UI, Expo Router,
  TanStack Query, auth screens, product detail dual view, scan/search UI.
  Triggers: /vita-mobile, mobile FSD, Expo screen. Not for Supabase migrations
  or Edge adapters. Carve-outs: dose-alarms/check-in → vita-habits; trust-badge
  /push-register → vita-trust; catalog bundle → vita-catalog.
version: 0.1.0
# Human-only; description triggers matter more than tags for auto-invoke
tags: [vita-guard, mobile, expo, fsd]
---
```

**Do not** rely on nested `metadata.owns` for routing. Owns live in the **skill body** and in `_shared/role-catalog.md`.

Each role skill body **must** follow `_shared/skill-template.md` headings (see Appendix A).

### 4.3 Role catalog (thinned Phase 1)

Roles are chosen by **ownership + failure mode**. **Phase 1 ships 6 skills** (orchestrator + 5 implementers), not 11.

| Role ID | Skill | Phase | Kind | Notes |
|---------|-------|-------|------|-------|
| `orchestrator` | `vita-orchestrator` | **1** | Parent protocol + **PM task breakdown** (merged) | Parent session only |
| `mobile` | `vita-mobile` | **1** | Implementer | Default client owner |
| `supabase` | `vita-supabase` | **1** | Implementer | Migrations, RLS, RPC, Edge hosts |
| `catalog` | `vita-catalog` | **1** | Implementer | Cascade + catalog adapters |
| `trust` | `vita-trust` | **1** | Implementer | Issues + push + trust adapters |
| `habits` | `vita-habits` | **1** | Implementer | Local alarms + Model A |
| `security` | — (gate `g-sec`) | 1 as **gate** | Checklist | Promote to skill only if invocation friction |
| `legal` | — (gate `g-legal`) | 1 as **gate** | Checklist | Same |
| `qa` | — (gate `g-qa`) | 1 as **gate** | Checklist | Same |
| `docs` | — (gate `g-docs`) | 1 as **gate** | Checklist | Same |
| `pm` | folded into orchestrator | 1 | — | Separate skill only if plans become multi-page SoT |
| `design` | — | **2** | — | Split from mobile when tokens/UI kit grow |
| `ops` | — | **2** | — | Split when bootstrap/EAS dominate |

**Rejected as separate day-1 roles:**

| Idea | Merge into | Why |
|------|------------|-----|
| OCR / auth / i18n / perf / dual-view specialists | mobile / catalog / gates | Feature slices, not continuous ownership |
| Full `vita-qa` / `vita-security` / `vita-legal` / `vita-docs` / `vita-pm` skills | `_shared/gates` + orchestrator | Avoid stale false-authority skills; gates stay short |

**Promotion criteria (gate → skill):** team invokes the same gate weekly with missing domain nuance; then add thin `vita-security` etc. **without** inventing new Owns product paths.

---

### 4.4 Role specifications

#### Shared protocol (all implementers + parent)

**Wiki-first (`_shared/wiki-first.md`):**

1. Read `graphify-out/GRAPH_REPORT.md`; compare built commit to `git rev-parse HEAD`.
2. **If stale:** proceed, but prefer **migrations + code** for runtime truth; note staleness in summary; if schema/RPC/behavior hubs are touched, parent schedules **G-DOCS** update (do not block all reads).
3. Open `vita-guard-doc/wiki/인덱스 (MOC).md` → only linked hubs for the task.
4. Pinpoint code paths; no whole-tree blind grep first.
5. Facts not in wiki → ask user or propose wiki note with `status: review` (do not invent).

**Hard constraints (`_shared/hard-constraints.md`):**

- Not a medical device; no diagnosis / interaction “safety score” copy (KD13)
- No Supabase service-role **secret material** in `apps/mobile` (patterns: `SERVICE_ROLE_KEY`, `service_role_key`, `SUPABASE_SERVICE_ROLE`, `supabaseServiceRole` — matches CI)
- **MFDS / optional DSLD keys: Edge + scripts only** — never ship in client bundles; never instruct agents to put `FOODSAFETYKOREA_KEY` in `apps/mobile` for product paths (**overrides** outdated API skill text — see §4.4.4 / Issue 6)
- Catalog client access: **RPC-only** (KD20)
- Trust remote push: **Confirmed only** (KD23/KD25); store copy KD31
- Check-in: **Model A** only (KD21)
- Alarms local / Trust server push (KD8)
- Anon search hard off unless KD29 + legal path (KD29)

**Enforcement model (KD-A15):** Skills encode policy in prose. **Harness does not sandbox paths.** Agents may edit outside Owns; DoD + gates + human review + CI catch violations. Owns is a **responsibility contract**, not a filesystem jail.

---

#### 4.4.1 `orchestrator` — Parent Tech Lead (+ PM)

| Field | Spec |
|-------|------|
| **Session** | **Parent only.** Never run as depth-1 subagent expected to spawn children. |
| **Mission** | Decompose requests into role-tagged tasks; assign `writer_role` + `owns_paths`; spawn depth-1 workers; run gate passes; merge handoffs; escalate KD conflicts |
| **Owns** | `.claude/skills/vita-orchestrator/`, `.claude/skills/_shared/` (protocol), `CLAUDE.md` role section, `.grok/AGENTS.md` + spawn templates |
| **Must-read** | `제품-개요`, `키-결정-KD`, `아키텍처-개요`, `모노레포-구조`, `설계-대안-OQ`, `PR-계획-이력`, this catalog |
| **Tools** | Full parent tools including `spawn_subagent`; **no** production Supabase mutations via MCP without explicit user approval; **no** secret printing |
| **Forbidden** | Delegating “orchestrate and fan-out” to a subagent; skipping G-SEC/G-TRUST/G-LEGAL when triggers match; inventing persona spawn params |
| **DoD** | Task cards with `role_id`, `writer_role`, `owns_paths[]`, `acceptance_criteria[]`, `gates_required[]`, deps, parallel groups; residual risks listed |
| **PM duties (merged)** | API-first contracts before parallel implement; security/testing called out as gates not separate “phases” |

**Task card minimum fields** (also in handoff schema):

```text
task_id, title, role_id, writer_role, owns_paths[], acceptance_criteria[],
gates_required[], blocked_by[], must_read_wiki[], related_kd[]
```

---

#### 4.4.2 `mobile` — Mobile / Expo / FSD (default client)

| Field | Spec |
|-------|------|
| **Mission** | Expo client default owner: FSD-lite, screens, features, entities, widgets, shared UI/i18n — **except exclusive carve-outs** |
| **Owns (default)** | `apps/mobile/**` **minus exclusive globs below** |
| **Exclusive carve-outs (not primary writer)** | See §4.5 — habits / trust / catalog win on their globs |
| **Must-read** | `모바일-FSD`, `인증-Auth`, `카탈로그-매칭` (client cascade), `Feature-Flags`, product detail dual-view design |
| **Tools** | Edit under default owns; `pnpm --filter mobile` lint/typecheck; `fsd-design` for placement disputes |
| **Forbidden** | Service-role secret patterns in mobile; MFDS/DSLD keys in mobile app env for product; direct catalog table SELECT; migrations/Edge without handoff; Model B check-in |
| **DoD** | FSD import direction OK; zod boundaries; i18n KO; lint/typecheck; **CI privileged-key patterns clean** (see §4.4.2 CI note); dual-view / auth deep links if touched |
| **Handoffs** | → supabase (RPC contracts); → catalog (offline resolve); → habits/trust (if shell needs specialist protocol); → parent for G-QA/G-LEGAL |

**CI note:** DoD “privileged key clean” means the **actual CI patterns** in `.github/workflows/ci.yml` (`SERVICE_ROLE_KEY|service_role_key|SUPABASE_SERVICE_ROLE|supabaseServiceRole`). Separately checklist: no `FOODSAFETYKOREA_KEY` / `DSLD_API_KEY` identifiers committed under `apps/mobile` for production paths (may not be CI-enforced yet — see PR-A2 follow-up).

---

#### 4.4.3 `supabase` — Supabase Backend

| Field | Spec |
|-------|------|
| **Mission** | Schema, RLS, DEFINER RPCs, grants, Storage, **shared Edge shell** (auth/cors conventions), cron comments, account-delete integrity, scaffolding **new** Edge functions not yet domain-owned |
| **Owns** | `supabase/migrations/**`, `supabase/tests/**`, `supabase/config.toml`, `scripts/ci/assert_rpc_grants.sql`, `supabase/functions/_shared/auth.ts`, `cors.ts`, `barcodes.ts` (shared non-domain), `supabase/functions/account-delete/**` |
| **Does not primarily own (domain carve-outs)** | Full trees: `catalog-resolve/**`, `catalog-sync/**` → **catalog** (incl. those `index.ts`); `issues-sync/**`, `issue-push/**` → **trust** (incl. those `index.ts`); adapters → §4.5; `_shared/i18n/**` → **catalog** |
| **Edge host policy** | **No** blanket `functions/*/index.ts` ownership. Domain roles own their function entrypoints and job bodies. Supabase owns **shared shell libraries** + account-delete + **greenfield** function scaffolding until a domain role is assigned. When catalog/trust edit domain `index.ts`, they must keep `isCronAuthorized` / CORS patterns consistent; **supabase reviews** via handoff or **G-SEC** (not dual-primary writer). |
| **Must-read** | `스키마-카탈로그`, `스키마-유저-도메인`, `RPC-API`, `보안-RLS`, `Edge-Functions`, `인증-Auth`, `Ops-부트스트랩` |
| **Tools** | SQL/Edge; Supabase MCP **inspect-only by default** — no schema/data mutation via MCP unless user explicitly approves in-session |
| **Forbidden** | Weakening RLS for convenience; DEFINER as over-privileged `postgres` when `definer_role` required (KD27); secrets in mobile; enabling `ff_anon_search` without KD/legal path; MCP destructive ops without approval; claiming primary write on catalog/trust function trees |
| **DoD** | Migrations noted; RLS tests updated; RPC grants assertable; Edge auth conventions documented when scaffolding |
| **Handoffs** | → catalog/trust (when reviewing domain index auth/cors); → mobile (RPC zod); → parent G-SEC; → G-DOCS |

**MCP risk:** Project `.grok/config.toml` enables Supabase MCP with broad features; subagents **inherit parent MCP** by default. Orchestrator checklist: remind supabase workers not to mutate via MCP; research-only leaves prefer `explore` without needing DB writes. When Claude agents land later, consider `mcpInheritance: none` for research agents.

---

#### 4.4.4 `catalog` — Catalog & Public APIs

| Field | Spec |
|-------|------|
| **Mission** | Resolve cascade, **catalog** adapters, normalize/upsert products, offline bundle export, **server ko localization** (L0/L1 helpers + scripts) |
| **Owns** | **Entire function trees (incl. `index.ts` job bodies):** `supabase/functions/catalog-resolve/**`, `catalog-sync/**`; **i18n:** `supabase/functions/_shared/i18n/**` (`localize_product.ts`, `llm_localize.ts`, glossaries/profiles); adapters: `mfds_catalog.ts`, `barcode_map.ts`, `nih_dsld.ts`, `merge.ts`, `content_hash.ts` (dual review if Trust-touched); `scripts/{export-catalog-bundle,seed-catalog,localize-catalog,test-adapters}.ts`; `apps/mobile/assets/catalog/**` |
| **Shared dual-review** | `adapters/types.ts`, `adapters/index.ts` barrel — any change needs handoff to the other of {catalog, trust} |
| **Auth/cors in domain index** | May edit CORS/auth **call sites** inside catalog function `index.ts`; must follow `_shared/auth.ts` / `cors.ts` patterns; **supabase** is reviewer (handoff / G-SEC), not co-primary writer |
| **Must-read** | `카탈로그-매칭`, `카탈로그-resolve-cascade`, `카탈로그-ko-localization`, `스키마-카탈로그`, `Phase0-MFDS`; `docs/design-catalog-*.md` |
| **Tools / API skills** | Load `foodsafetykorea-api` (**C003/C005** — not as authority for key placement), `openfoodfacts-api`, `nih-dsld-api` before live calls |
| **Key placement override (mandatory)** | **Ignore** any API skill text that places `FOODSAFETYKOREA_KEY` in `mobile/.env` for product use. Correct placement: **Edge secrets / scripts env / server-only**. Do not log key values. Follow-up PR must fix foodsafetykorea skill docs (PR-A2b). |
| **Forbidden** | Logging secrets; treating DSLD structure/function as 식약처 기능성; unbounded API spam; editing Trust adapters (`mfds_issues`, `issue_*`) without trust writer |
| **DoD** | Adapter tests; cascade order offline → RPC → API → miss; source attribution; bundle policy if changed |
| **Handoffs** | → mobile (client cascade); → supabase (schema); → trust (product identity for linking); → G-LEGAL if new source_system |

---

#### 4.4.5 `trust` — Trust / Issues / Push

| Field | Spec |
|-------|------|
| **Mission** | Issue ingest, product linking tiers, Confirmed-only outbox, issue-push claim, Trust UI contracts |
| **Owns** | **Entire function trees (incl. `index.ts` job bodies):** `supabase/functions/issues-sync/**`, `issue-push/**`; adapters: **`mfds_issues.ts`, `issue_link.ts`, `issue_outbox.ts`, `issue_push.ts`**; scripts `manual-link-issue.ts`, `test-issue-link.ts`, `test-issue-push.ts`; mobile `widgets/trust-badge/**`, `features/push-register/**` |
| **Shared dual-review** | `adapters/types.ts`, `adapters/index.ts` |
| **Auth/cors in domain index** | Same as catalog: primary writer = trust; supabase reviews cron secret / CORS consistency via handoff or G-SEC |
| **Must-read** | `Trust-Watch`, `Ops-푸시-EAS`, `Edge-Functions`, `보안-RLS`, `Legal-컴플라이언스` (KD31) |
| **Tools / API skills** | Load **`foodsafetykorea-api` (I0490)** before live MFDS issue calls; key placement same override as catalog (server/Edge/scripts only). OFF/DSLD **not** primary for Trust. |
| **Forbidden** | Pushing Possible tier; store copy “모든 회수 즉시 알림”; lowering KD23 thresholds without KD + G-LEGAL + G-SEC |
| **DoD** | Suppress rules; SKIP LOCKED claim preserved; deep links correct; push checklist addressed or deferred |
| **Handoffs** | → mobile (detail highlight shell); → supabase (cron/auth); → parent G-TRUST/G-LEGAL/G-QA |

---

#### 4.4.6 `habits` — Habits / Alarms / Check-in

| Field | Spec |
|-------|------|
| **Mission** | Local multi-dose alarms, permissions, min-interval, Model A check-in + offline queue |
| **Owns (exclusive)** | `apps/mobile/src/features/dose-alarms/**` (includes `schedule` modules), `apps/mobile/src/features/check-in/**`, `apps/mobile/src/widgets/alarms/**` |
| **stack-today coupling (real paths)** | Under `apps/mobile/src/features/stack-today/` files are only: `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts`, `use-stack-mutations.ts`. **There is no `*schedule*` file.** Pure schedule implementation lives in `dose-alarms/**` (habits). Alarm **call sites** are in `use-stack-mutations.ts` (imports `dose-alarm-context`, `cancelDoseAlarmsForItem` / permission+reconcile on add/update). |
| **Writer rules for stack-today** | Default primary = **mobile** for `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts`, and stack CRUD presentation. For `use-stack-mutations.ts`: task card sets **`writer_role: habits`** when the change is alarm reconcile/cancel/permission sync; **`writer_role: mobile`** when the change is stack RPC/mutation shape without alarm side effects; dual handoff if both. **Never use a `*schedule*` glob.** |
| **Must-read** | `알람-체크인`, `docs/qa-local-alarms.md`, KD21/KD26/KD30 |
| **Forbidden** | Server dose push as primary reminder; Model B; medical dosing advice |
| **DoD** | Local wall-clock; min-interval; Model A uniqueness; permission UX; QA alarm scenarios |
| **Handoffs** | → mobile (Today compose / non-alarm stack-today files); → supabase (intake/stack columns); → parent G-QA |

---

#### 4.4.7 Gate checklists (not Phase-1 skills)

Stored under `_shared/gates/`. Gates are **parent orchestrator steps**, not explore-only work.

| Gate ID | File | Trigger | Blockers |
|---------|------|---------|----------|
| **G-SEC** | `g-sec.md` | RLS, DEFINER, Edge auth, Storage, cron secrets, key placement | open CRITICAL/HIGH findings (`Status: open`) |
| **G-TRUST** | `g-trust.md` | issue thresholds, push eligibility, Trust copy | Possible push; KD31 violations |
| **G-LEGAL** | `g-legal.md` | privacy/terms/consent/disclaimer/store listing/new processors | unreviewed claim language |
| **G-QA** | `g-qa.md` | user-visible feature complete | failed CRITICAL checklist items |
| **G-DOCS** | `g-docs.md` | schema/RPC/behavior change | hubs not updated / unacked `status: review` |

**How gates run (capability-accurate):**

1. **Optional pre-gate research:** parent may spawn `subagent_type: explore` (read + shell, **no file writes**) to gather evidence.
2. **Gate write step:** parent either (a) runs the checklist **inline in the parent session** and writes `review_file`, or (b) spawns a depth-1 **`general-purpose`** leaf whose prompt loads `_shared/gates/g-*.md` + `_shared/review-status-grammar.md` and **writes** `review_file`.
3. **Never** use `explore` to write `review_file` — explore cannot edit files.

Gate output uses **`review_file` Status grammar** (§5.3), not handoff `ready|blocked`.

Legal gate states: **engineering review only**, not counsel.

---

### 4.5 Path ownership matrix (default + exclusive carve-outs)

**Rule:** Default client writer = `mobile`. Exclusive globs override. Orchestrator **must** set `writer_role` + `owns_paths` on every file-touching task. Single writer; other role reviews via handoff/gate.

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
```

**Edge ownership summary (KD-A21):**

| Layer | Owner |
|-------|--------|
| Shared shell libs (`_shared/auth`, `cors`, `barcodes`) | supabase |
| Domain job body + entrypoint (`catalog-*/index.ts`, `issue*/index.ts`) | catalog or trust |
| Account lifecycle function | supabase |
| New unassigned Edge function | supabase scaffolds → then assign domain role |

#### Conflict examples

| Situation | Writer | Reviewer |
|-----------|--------|----------|
| Alarm **PermissionBanner** copy/layout | habits | mobile (if shared UI tokens) |
| min-interval **logic** in dose-alarms | habits | G-QA |
| `use-stack-mutations` alarm reconcile hooks | habits | mobile |
| `use-stack-mutations` stack RPC fields only | mobile | habits (if alarm side effects risk) |
| `use-my-stack-today` query hydrate | mobile | — |
| Trust **badge** widget | trust | mobile (product detail composition) |
| Product detail page **embedding** badge | mobile | trust (tier copy) |
| `catalog-resolve/index.ts` cascade logic | catalog | supabase (auth/cors patterns) / G-SEC |
| `issues-sync/index.ts` Confirmed enqueue | trust | supabase (cron auth) / G-TRUST |
| `_shared/i18n/localize_product.ts` | catalog | G-LEGAL if user-facing claim wording |
| `adapters/index.ts` re-export | whoever needs export | other of catalog/trust must ack |
| Offline bundle schema field | catalog | mobile (consume path) |

---

### 4.6 Orchestration protocol

#### 4.6.1 Entry flow (parent only)

```mermaid
flowchart TD
  A[User request in PARENT session] --> B[Load vita-orchestrator skill]
  B --> C[Wiki-first + note graph freshness]
  C --> D[Emit task cards: writer_role owns_paths AC gates]
  D --> E{Needs parallel research?}
  E -->|yes| F[Parent spawns explore leaves]
  E -->|no| G[Parent spawns domain leaves OR implements small task]
  F --> G
  G --> H[Collect summary_file / handoffs]
  H --> I{gates_required?}
  I -->|optional research| R[Parent may spawn explore — read-only evidence]
  R --> J
  I -->|yes| J[Parent gate step: write review_file inline OR spawn general-purpose leaf]
  I -->|no| K[G-DOCS if behavior changed]
  J --> L{CRITICAL/HIGH open?}
  L -->|yes| M[Parent spawns fix leaf general-purpose with review_file]
  M --> J
  L -->|no| K
  K --> N[Human merge / ship]
```

**Spawn is always a parent action**, never nested agent capability.  
**Gates never use explore to write findings** — explore is research-only; `review_file` requires parent or `general-purpose`.

#### 4.6.2 When to route which implementer

| Signal | Primary | Gates often |
|--------|---------|-------------|
| UI / Expo / FSD / screen | mobile | G-QA, G-LEGAL if health copy |
| Migration / RLS / RPC host | supabase | **G-SEC** |
| Barcode / adapter catalog / bundle / OFF / DSLD | catalog | G-QA; G-LEGAL if new source |
| Recall / issue / push / outbox | trust | **G-TRUST**, G-LEGAL if copy |
| Alarm / check-in / min-interval | habits | G-QA |
| “Break into tasks only” | orchestrator (inline PM) | — |
| Wiki stale / hub wrong | parent G-DOCS | G-DOCS |

#### 4.6.3 Sequential vs parallel

| Pattern | When | Notes |
|---------|------|-------|
| Seq schema → client | RPC contract first | supabase then mobile |
| Seq catalog server → bundle → client | Export pipeline | catalog then mobile |
| Parallel independent globs | No shared files | e.g. habits // trust if paths disjoint |
| Parallel research | Ambiguous bug | parent spawns 2× `explore` |
| Fan-in gates | After implement | parent spawns gate leaves |

**Conflict:** KD wins; wiki vs code → code/migrations for runtime + G-DOCS fix; human breaks product ties; single writer per path.

#### 4.6.4 Harness invocation table (enforced vs convention)

| Mechanism | Claude Code | Grok Build | Enforced by harness? |
|-----------|-------------|------------|----------------------|
| Load domain skill `/vita-catalog` | Yes (skills) | Yes (discovers `.claude/skills`) | Yes (discovery) |
| `@trust` alias | Orchestrator/human expands | Same | **No** — prompt convention |
| Parent-only fan-out | Main session routes Task leaves | Main session `spawn_subagent` | **Yes** (Grok depth 1) |
| Persona on spawn | N/A | **Not a parameter** | N/A |
| Process Status grammar | Prompt / code-reviewer skill | Prompt includes grammar; optional future roles | **Prompt convention** Phase 1 |
| Owns path sandbox | No | No | **No** — DoD + review + CI |
| Supabase MCP writes | MCP tool policy | Inherited MCP; skill Forbidden | **Weak** — human approval required |

#### 4.6.5 Parent prompt templates

See `.grok/prompts/parent-spawn-domain.md` and `parent-spawn-gate.md` (Phase 1 files). Orchestrator skill inlines the same text so Claude-only users need not open `.grok/`.

---

## 5. API / Interface (agent invocation)

### 5.1 User-facing invocation

| Style | Example | Resolution |
|-------|---------|------------|
| Slash skill | `/vita-mobile`, `/vita-catalog` | Skill `name` |
| Natural language | “알람 min-interval 버그” | Parent orchestrator → `habits` |
| Explicit alias | `@trust: push 미발송` | **Convention** expanded by parent to `vita-trust` skill path |
| Research | “explore how issue-push claims” | `subagent_type: explore` |
| Gate | “security review this RLS diff” | Parent gate prompt + `g-sec.md` |

**Alias table (prompt convention):**

| Alias | role_id / skill |
|-------|-----------------|
| `@mobile`, `@expo`, `@fsd` | mobile / vita-mobile |
| `@backend`, `@supabase`, `@rls` | supabase / vita-supabase |
| `@catalog`, `@mfds`, `@dsld`, `@off` | catalog / vita-catalog |
| `@trust`, `@issues`, `@push` | trust / vita-trust |
| `@habits`, `@alarms`, `@checkin` | habits / vita-habits |
| `@tl`, `@orchestrator` | orchestrator (parent) |
| `@sec`, `@legal`, `@qa`, `@docs` | **gates** g-sec / g-legal / g-qa / g-docs (not Phase-1 skills) |

### 5.2 Subagent spawn interface (Grok — accurate)

| Param | Use in Vita protocol |
|-------|----------------------|
| `prompt` | **Must** include absolute skill path(s), task card, output paths, “do not spawn” |
| `description` | 3–5 word label |
| `subagent_type` | `general-purpose` for **implement** and **gate review** (must write files); **`explore` for research only** (shell ok, **no edits** — cannot write `review_file`). Prefer explore over `capability_mode: read-only` when shell is needed for investigation |
| `capability_mode` | `all` for implementers and gate writers; use sparingly — `read-only` also blocks shell |
| `isolation` | `worktree` if parallel writers risk; else `none` |
| `background` | Parallel independent leaves |
| `resume_from` | Research → implement continuity (same agent type) |
| `cwd` | Rare; default repo root |
| **`persona`** | **Does not exist — never document as spawn API** |

**Claude Code:** Main session loads orchestrator; Task/subagents receive the same prompt contents; leaves do not re-orchestrate.

### 5.3 Artifacts: handoff vs review_file (do not merge formats)

| Artifact | Purpose | Status / fields grammar |
|----------|---------|-------------------------|
| **Handoff** | Cross-role **contracts** (API shapes, paths, dual-review ack) | `status: ready \| blocked \| needs_decision` |
| **summary_file** | Implementer completion narrative | Freeform + DoD checklist |
| **review_file** | **Gate findings** (security/qa/legal/code review) | Per-finding **`Status: open \| fixed \| wontfix`** + optional **`Response:`** (implementer/reviewer loop) |

#### Handoff schema (`schema_version: 1`)

Path: `.agent/handoffs/<timestamp>-<from>-to-<to>.md` (gitignored) **or** PR body section when multi-human.

Required fields:

```markdown
# Handoff
- schema_version: 1
- from_role: catalog
- to_role: mobile
- task_id: T12
- status: ready | blocked | needs_decision
- writer_role: catalog
- single_writer: true
- owns_paths:
  - supabase/functions/catalog-resolve/index.ts
- gates_required: []          # usually empty on pure contract handoff
- acceptance_criteria:
  - [ ] Client handles new miss reason code X
- blocked_by: []
- related_wiki: [카탈로그-resolve-cascade, 모바일-FSD]
- kd_refs: [KD20]
- contract:
  - summary: ...
  - inputs: ...
  - outputs: ...
  - error_codes: ...
- open_questions: []
- risks: []
- dod_self_check:
  - [ ] ...
```

#### Review Status grammar (`_shared/review-status-grammar.md`)

Aligned with Grok bundled implementer/reviewer personas:

```markdown
## Finding N: <title>
- **Severity**: critical | high | medium | low | informational
- **Gate**: G-SEC | G-TRUST | G-LEGAL | G-QA | G-DOCS | code-review
- **Location**: path:line
- **Description**: ...
- **Suggestion**: ...
- **Status**: open
# After implementer pass:
- **Status**: fixed | wontfix
- **Response**: <what changed or why wontfix>
```

**When to use which:**

- Cross-role API/path agreement → **handoff**
- Gate or code review issues → **review_file**
- Never overload handoff `status: ready` to mean “security clean”

#### Worked example (dual files)

1. Parent assigns T12 writer=catalog; catalog writes code + `summary_file`.
2. Catalog → mobile **handoff** (`status: ready`) with resolve error codes.
3. Parent spawns gate leaf G-SEC with `review_file` path; findings `Status: open`.
4. Parent spawns fix leaf with same `review_file`; implementer sets `fixed` + `Response`.
5. Parent re-runs gate leaf until no CRITICAL/HIGH open.
6. Mobile implements against handoff contract; G-QA on device checklist.

---

## 6. Data Model (registry / file layout)

### 6.1 Role registry (`_shared/role-catalog.md`)

| role_id | skill | phase | kind | primary_globs |
|---------|-------|-------|------|---------------|
| orchestrator | vita-orchestrator | 1 | parent | skills + CLAUDE agents section |
| mobile | vita-mobile | 1 | implementer | apps/mobile/** minus carve-outs |
| supabase | vita-supabase | 1 | implementer | migrations, tests, config, `_shared/{auth,cors,barcodes}`, account-delete; **not** domain Edge trees |
| catalog | vita-catalog | 1 | implementer | catalog-resolve/**, catalog-sync/** (incl. index), `_shared/i18n/**`, catalog adapters, bundle |
| trust | vita-trust | 1 | implementer | issues-sync/**, issue-push/** (incl. index), trust adapters, badge/push-register |
| habits | vita-habits | 1 | implementer | dose-alarms/**, check-in/**, alarms widget; alarm hooks in stack-today/use-stack-mutations.ts per task card |
| (gates) | _shared/gates/* | 1 | gate | n/a (parent step / general-purpose writer) |

`catalog_version: 3` after Edge/stack-today ownership clarifications (Rev 2).

### 6.2 Versioning

| Asset | Field | Policy |
|-------|-------|--------|
| Skill | frontmatter `version` | Human semver; unenforced by harness |
| Handoff | `schema_version` | Breaking → bump + orchestrator note |
| Role catalog | `catalog_version` | Bump on add/merge roles |

### 6.3 Git policy

| Path | Tracked? |
|------|----------|
| `.claude/skills/vita-*/**` | Yes |
| `.claude/skills/_shared/**` | Yes |
| `.grok/AGENTS.md`, `.grok/prompts/**` | Yes |
| `.agent/README.md` | Yes |
| `.agent/handoffs/**` | **No** (gitignore) |
| `docs/plans/**` | Yes when multi-human |

**Name collision note:** `.agent/` (local handoffs) ≠ `.agents/skills/` (some harness skill roots). README must warn against typos.

---

## 7. Alternatives Considered

### Alt-1: Pure Claude agents only

Pros: tool allowlists. Cons: empty today; weak Grok story. **Defer** stubs to Phase 2.

### Alt-2: Pure Grok personas/roles for domains

Pros: I/O contracts. Cons: Claude teammates miss them; long checklists in TOML. **Use skills for domain.**

### Alt-3: Eleven Phase-1 full skills (prior draft)

Pros: every gate slashable. Cons: stale false authority on small monorepo; pm∩orchestrator. **Rejected** for Phase 1; gates in `_shared`.

### Alt-4: Mega single `vita-guard` skill

Pros: one entry. Cons: context bloat; weak parallelization. **Rejected.**

### Alt-5: External LangGraph / durable Agents SDK orchestration

Pros: durable multi-step. Cons: NG1 ops burden. **Out of scope.**

### Alt-6: Rely on `spawn_subagent(persona=…)` 

**Impossible** on current Grok — not an alternative, a footgun. Documented as forbidden assumption.

---

## 8. Security & Privacy

| Risk | Mitigation |
|------|------------|
| service role material in mobile | Forbidden + CI patterns + G-SEC |
| MFDS key in client | hard-constraints override API skill; PR-A2b fix foodsafetykorea docs; optional CI grep later |
| Possible-tier push | G-TRUST + trust skill |
| DEFINER over-grant | G-SEC |
| Medical claims | G-LEGAL + hard-constraints |
| Supabase MCP destructive use | Parent approval; skill Forbidden; document inheritance |
| PII in handoffs | Synthetic fixtures only |
| Subagent depth abuse | Parent-only spawn; leaves forbidden to spawn |

**Capability defaults:**

| Work | Recommendation |
|------|----------------|
| Research / pre-gate evidence | `subagent_type: explore` (shell ok, **no file edits**) |
| Implement | `general-purpose` + `capability_mode: all` |
| Gate review (write `review_file`) | Parent inline **or** `general-purpose` leaf + `g-*.md` + Status grammar — **not explore** |
| Parent | Full tools; orchestrator skill; may run gates without spawning |

---

## 9. Observability

| Signal | How |
|--------|-----|
| Role used | Task cards / handoff `from_role` |
| Gate failures | review_file severity + Status |
| Graph freshness | GRAPH_REPORT commit vs HEAD; stale → note + G-DOCS if hubs touched |
| CI | lint/typecheck/privileged-key grep — agents must not disable |
| Skill discovery smoke | Manual: list skills includes `vita-*`, not `_shared` |

---

## 10. Rollout Plan

### Phase 0 — Design accepted

- Human ack of parent-only orchestration, thinned roles, adapter split

### Phase 1 — Minimal ship set

**Skills:** orchestrator + mobile + supabase + catalog + trust + habits  
**Shared:** wiki-first, hard-constraints, handoff-schema, review-status-grammar, skill-template, role-catalog, gates/*  
**Grok minimal:** AGENTS.md + parent spawn templates  
**CLAUDE.md** role section  
**Follow-up:** API skill key-doc fix (foodsafetykorea)

**Success criteria (testable):**

1. Skill names unique; each `vita-*/SKILL.md` has valid `name`+`description` frontmatter  
2. Every must-read wiki title resolves to a file under `vita-guard-doc/wiki/`  
3. hard-constraints cite real KD numbers (KD8/13/20/21/23/25/27/29/31)  
4. `_shared` is **not** listed as an invocable skill  
5. Manual smoke: load `/vita-catalog` → instructions mention cascade order + **server-only keys** override  
6. Manual smoke: orchestrator skill states **parent-only** + **no persona spawn param** + **depth 1**  
7. Adapter ownership globs list trust vs catalog files correctly  

### Phase 2

- Optional thin gate skills if needed  
- Optional `.grok/roles` + personas with `prompt_file` **if** team confirms resolution path  
- Optional Claude agent stubs  
- `scripts/check-agent-skills.ts` (frontmatter + wiki links)  
- design/ops role splits  

### Phase 3

- Feed recurring gate failures into checklists  
- Optional CI for MFDS key identifiers under `apps/mobile`  

---

## 11. Open Questions

| ID | Question | Default |
|----|----------|---------|
| OQ1 | Handoffs gitignored vs `docs/plans` check-in? | gitignore handoffs; check in multi-human plans |
| OQ2 | Promote any gate to skill in Phase 1? | **No** |
| OQ3 | Human owner for G-LEGAL acceptance? | Repo maintainer until counsel workflow |
| OQ4 | Fix foodsafetykorea skill in same PR as vita-catalog? | Prefer **PR-A2b** immediately after A2 |
| OQ5 | Move `_shared` out of skills tree if discovery noise? | Keep; move only if problem observed |
| OQ6 | Allow Supabase MCP writes for supabase role? | **No** without explicit user approval each session |
| OQ7 | Keep `vita-` prefix? | **Yes** |

*(Spawn/persona/session/role-count/enforcement resolved as KD-A entries — not left as OQs.)*

---

## 12. References

### In-repo

- `CLAUDE.md`, `vita-guard-doc/wiki/*`, `graphify-out/GRAPH_REPORT.md`
- `.claude/skills/{foodsafetykorea-api,openfoodfacts-api,nih-dsld-api}/`
- `.grok/config.toml`
- `.github/workflows/ci.yml` (privileged key patterns)
- `supabase/functions/_shared/adapters/*`
- `docs/design-catalog-resolve-cascade.md`

### Harness docs

- `~/.grok/docs/user-guide/08-skills.md`
- `~/.grok/docs/user-guide/16-subagents.md` — **depth limit 1**; personas via resolution/roles; spawn params list
- `~/.grok/bundled/{personas,roles,agents}/`

---

## 13. Key Decisions

| ID | Decision | Choice | Rationale |
|----|----------|--------|-----------|
| **KD-A1** | Artifact format | Hybrid skills + shared gates + **minimal Grok AGENTS/templates** in Phase 1; personas/roles automation Phase 2 | Skills work today on both harnesses; do not overclaim persona composition |
| **KD-A2** | Phase-1 role set | **6 skills**: orchestrator + 5 implementers; security/legal/qa/docs as **gates**; pm folded into orchestrator | Avoid sprawl on small monorepo; promote later |
| **KD-A3** | Knowledge loading | Graphify + wiki first; stale → proceed with note + code/migrations truth + G-DOCS if hubs touched | Matches CLAUDE.md |
| **KD-A4** | API skills | Dependencies of **catalog and trust** (I0490); not separate roles | Trust needs MFDS issues API |
| **KD-A5** | habits vs mobile | Separate implementer; exclusive globs | Protocol regressions |
| **KD-A6** | trust vs supabase/catalog | Separate implementer; **split adapter files** | Confirmed-only policy ownership |
| **KD-A7** | Legal | Engineering gate only | Not counsel |
| **KD-A8** | Review gates | G-SEC…G-DOCS named checklists | Explicit blockers |
| **KD-A9** | Naming | `vita-` prefix; `@alias` = convention | Avoid global skill clashes |
| **KD-A10** | Process loop | Parent sequential leaves + **Status grammar in prompt**; **no** `spawn_subagent(persona=)` | Matches Grok docs |
| **KD-A11** | Secrets | Server-only keys; CI for Supabase privileged patterns; API skill override for MFDS | CI incomplete for MFDS — docs + follow-up |
| **KD-A12** | Phase-1 deliverable | Scaffold skills/gates/templates only | No product features |
| **KD-A13** | Ownership conflicts | Task card `writer_role` + exclusive globs | Single writer |
| **KD-A14** | Facts outside wiki | Ask or `status: review` | No invented KD |
| **KD-A15** | Enforcement | Prompt DoD + gates + human + CI; **no path sandbox** from skills | Harness limitation |
| **KD-A16** | Orchestrator session | **Parent session only**; depth-1 leaves; leaves must not spawn | Grok max nesting depth 1 |
| **KD-A17** | Grok process attachment | Phase 1 = skill/gate text **prepended in `prompt`**; optional `.grok/roles` later | No persona spawn param |
| **KD-A18** | Adapter ownership | catalog vs trust file split; dual handoff for `types.ts`/`index.ts` | Prevent wrong writer on push eligibility |
| **KD-A19** | Handoff vs review | Separate artifacts and grammars | Compatible with implementer/reviewer Status fields |
| **KD-A20** | Research toolset | Prefer `subagent_type: explore` over `capability_mode: read-only` when shell needed | Grok mode accuracy |
| **KD-A21** | Edge function ownership | Domain roles own full domain trees incl. `index.ts`; supabase owns shared shell + account-delete + greenfield scaffold; reviews auth/cors via handoff/G-SEC | Removes dual-primary on catalog/trust entrypoints |
| **KD-A22** | stack-today paths | Real files only; habits exclusive on dose-alarms/check-in/alarms widget; `use-stack-mutations.ts` writer by task (habits if alarm hooks) | Drop fictional `*schedule*` glob |
| **KD-A23** | Gate execution | Parent step or `general-purpose` leaf writes `review_file`; explore is research-only pre-gate | explore cannot edit files |

---

## 14. PR Plan

Scaffold only. **Ordering fixed for realism.**

### Dependency graph

```mermaid
flowchart LR
  A0[PR-A0 shared + gates + templates] --> A2[PR-A2 implementers]
  A0 --> A1[PR-A1 orchestrator + CLAUDE + Grok package]
  A2 --> A2b[PR-A2b API skill key docs]
  A1 --> A3[PR-A3 smoke checklist note]
  A2 --> A3
```

- **A2 depends only on A0** (not A1).  
- **A1 parallel with A2** after A0.  
- A3 is a tiny docs PR or checklist in A1 if preferred.

---

### PR-A0 — Shared foundation

**Title:** `chore(agents): shared protocols, gates, skill template, handoff/review grammar`

**Files:**

- `.claude/skills/_shared/README.md` (non-skill)
- `.claude/skills/_shared/wiki-first.md`
- `.claude/skills/_shared/hard-constraints.md`
- `.claude/skills/_shared/handoff-schema.md`
- `.claude/skills/_shared/review-status-grammar.md`
- `.claude/skills/_shared/skill-template.md`
- `.claude/skills/_shared/role-catalog.md` (`catalog_version: 2`)
- `.claude/skills/_shared/gates/{g-sec,g-trust,g-legal,g-qa,g-docs}.md`
- `.agent/README.md`
- `.gitignore` — `.agent/handoffs/`

**AC:**

- [ ] `_shared` has **no** `SKILL.md`
- [ ] hard-constraints cite KD8/13/20/21/23/25/27/29/31
- [ ] hard-constraints **override** mobile `.env` for MFDS keys (server/Edge/scripts only)
- [ ] handoff schema includes `schema_version`, `gates_required`, `writer_role`, `owns_paths`, `acceptance_criteria`, `blocked_by`
- [ ] review grammar uses `Status: open|fixed|wontfix` + `Response`
- [ ] skill-template lists **all required headings** with placeholders (no ellipsis-only body)
- [ ] role-catalog lists 6 Phase-1 skills + gates; `catalog_version: 3`; matrix matches §4.5 (Edge split, i18n, real stack-today files)
- [ ] `.agent/README` notes ≠ `.agents/skills`

---

### PR-A1 — Orchestrator + harness entrypoints

**Title:** `chore(agents): vita-orchestrator parent protocol + CLAUDE.md + Grok AGENTS`

**Files:**

- `.claude/skills/vita-orchestrator/SKILL.md` (filled from template; parent-only; PM merged; spawn templates inlined)
- `.grok/AGENTS.md`
- `.grok/prompts/parent-spawn-domain.md`
- `.grok/prompts/parent-spawn-gate.md`
- `CLAUDE.md` — Role agents section (table, aliases=convention, depth-1, no persona param)

**Depends:** A0  

**AC:**

- [ ] States orchestrator is **parent-session-only**
- [ ] Documents Grok spawn params **without** persona
- [ ] Documents depth limit 1; leaves must not spawn
- [ ] Task card fields match §4.4.1
- [ ] Gate IDs linked to `_shared/gates/*`
- [ ] Gate spawn template: **`general-purpose` writes review_file**; optional **explore** pre-gate research only
- [ ] Alias table marked prompt convention

---

### PR-A2 — Five implementer skills

**Title:** `chore(agents): vita-mobile, vita-supabase, vita-catalog, vita-trust, vita-habits`

**Files:** five `SKILL.md` from template  

**Depends:** A0 only (parallel with A1)

**AC:**

- [ ] Unique `name`s; descriptions include trigger phrases
- [ ] Every must-read wiki filename exists on disk
- [ ] catalog + trust list **split adapter globs**
- [ ] catalog owns full `catalog-resolve/**` + `catalog-sync/**` (incl. index) and `_shared/i18n/**`
- [ ] trust owns full `issues-sync/**` + `issue-push/**` (incl. index)
- [ ] supabase Owns **omit** domain function trees and blanket `*/index.ts`; owns shared auth/cors + account-delete
- [ ] trust Tools: load foodsafetykorea **I0490**
- [ ] catalog Tools: C003/C005 + OFF + DSLD + **key placement override**
- [ ] mobile documents default owns + carve-outs
- [ ] mobile DoD cites **actual CI privileged-key patterns**
- [ ] supabase Forbidden: MCP mutate without approval
- [ ] habits owns dose-alarms/check-in/alarms widget; stack-today lists **real files**; no `*schedule*` glob; `use-stack-mutations.ts` writer rules
- [ ] Each skill: Mission, Owns, Must-read, Tools, Forbidden, Execution, DoD, Handoffs, Related

---

### PR-A2b — API skill key alignment (follow-up)

**Title:** `fix(skills): foodsafetykorea key placement server-only; align OFF/DSLD env notes`

**Files:**

- `.claude/skills/foodsafetykorea-api/SKILL.md` (+ env reference if needed)
- Check OFF/DSLD skills for client-key anti-patterns

**Depends:** A2 recommended (or parallel if careful)

**AC:**

- [ ] No instruction to put `FOODSAFETYKOREA_KEY` in `apps/mobile` for production product paths
- [ ] Points to Edge/scripts secrets; notes legacy local dev only if any, with warning
- [ ] vita-catalog still restates override

**Optional same PR:** CI grep for `FOODSAFETYKOREA_KEY|DSLD_API_KEY` under `apps/mobile` (or separate ops PR).

---

### PR-A3 — Smoke verification note (optional if A1/A2 AC sufficient)

**Title:** `docs(agents): Phase-1 agent smoke checklist`

**Files:** `docs/ops/agent-skills-smoke.md` or section in CLAUDE.md  

**AC:**

- [ ] Checklist items = §10 success criteria 1–7
- [ ] Runbook for humans after merge

---

### PR-A4 (Phase 2, optional) — Grok roles / Claude agents

Only after Phase 1 used in anger:

- `.grok/roles/*.toml` with documented resolution behavior (not inventing spawn params)
- Optional `.claude/agents/vita-*.md` stubs

---

### PR-A5 (optional) — Design into wiki

- `docs/design-role-based-agents.md` + MOC link + graphify structure refresh

---

### Out of scope for all above

Migrations, Edge logic, mobile features, catalog export behavior changes — **definitions and API-skill doc fixes only** (A2b is docs).

---

## Appendix A — Required skill template headings

Ship as `_shared/skill-template.md`. Every `vita-*` skill copies and fills:

```markdown
---
name: vita-<role>
description: >
  <what + when to use + trigger phrases + what NOT to use>
version: 0.1.0
tags: [vita-guard, <role>]
---

# vita-<role>

## Mission
<1 paragraph>

## Session / spawn rules
- Implementer leaf: may run as depth-1 subagent; **must not spawn**
- (orchestrator only): parent session only

## Owns
- Exclusive globs:
- Default globs (if any):
- Dual-review paths:

## Must-read (wiki-first)
1. Follow ../_shared/wiki-first.md
2. Hubs: ...
3. ../_shared/hard-constraints.md

## Tools
- ...
- Related skills: ...

## Forbidden
- ...

## Execution
1. Wiki-first
2. Read task card (writer_role, owns_paths, AC, gates)
3. Implement smallest change
4. Write summary_file
5. Emit handoffs if cross-role contracts changed

## Definition of Done
- [ ] ...
- [ ] gates_required left for parent if not self-checkable

## Handoffs
- When to write handoff (schema v1)
- Typical to_role targets

## Related
- Skills, gates, designs
```

Appendix A no longer uses ellipsis-only “Mission: …” without structure — PR authors fill every heading.

---

## Appendix B — Mapping global skills → Vita

| Global skill | Use with Vita? | Notes |
|--------------|----------------|-------|
| frontend-agent | Partial | Prefer vita-mobile + fsd-design |
| backend-agent | Partial | Prefer vita-supabase |
| pm-agent | Pattern only | Folded into vita-orchestrator |
| qa-agent | Pattern only | Use g-qa.md |
| code-reviewer / security-auditor personas | Process patterns | Status grammar in `_shared`; prompt-prepend Phase 1 |
| fsd-design | Yes | Placement disputes |
| wiki-llm | Explicit `/wiki-llm` only | Structural wiki |
| foodsafetykorea-api | Yes | catalog C003/C005 + trust I0490; **keys server-only** after A2b |
| openfoodfacts-api / nih-dsld-api | Yes | catalog only |

---

## Appendix C — Revision history

| Date | Change |
|------|--------|
| 2026-08-05 | Initial draft |
| 2026-08-05 | **Rev 1:** Fix Grok spawn/persona truth; parent-only depth-1 orchestration; split trust/catalog adapters; thin Phase-1 to 6 skills + gates; handoff vs review_file grammar; API key override; ownership carve-outs; enforcement KD-A15–A20; PR plan dependencies and smoke AC; section 5 heading; explore vs read-only; stale graph policy; MCP inheritance; CI pattern precision; skill template |
| 2026-08-05 | **Rev 2:** N1 real stack-today paths + use-stack-mutations writer rules; N2 Edge host carve-out (domain owns index.ts; supabase shared shell); N3 catalog owns `_shared/i18n/**`; N4 gates = parent/general-purpose writers, explore research-only; KD-A21–A23 |

---

*End of design document.*
