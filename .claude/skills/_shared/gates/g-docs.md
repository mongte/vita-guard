# G-DOCS — Documentation / wiki freshness gate

| Field | Value |
|-------|--------|
| **Gate ID** | G-DOCS |
| **Kind** | Checklist (not a full skill) |
| **Output** | `review_file` using `../review-status-grammar.md` |
| **Blockers** | Required hubs not updated **and** no accepted plan; unacked `status: review` notes that gate the change |
| **Writer** | Parent session inline, or depth-1 `general-purpose` leaf (not `explore`) |

Design ref: `docs/design-vita-guard-role-agents.md` §4.4 Shared (stale graph), §4.4.7, KD-A3, KD-A14.

---

## Triggers

- Schema / migrations that change runtime contracts
- RPC surface or grant changes
- Edge behavior changes (catalog-resolve, issues-sync, issue-push, auth)
- Product behavior users or agents must know (cascade, Trust tiers, alarms)
- Graph reported **stale** while schema/RPC/behavior hubs were touched
- New KD proposal or design doc that should link from MOC

---

## Checklist

### 1. Identify impacted hubs

- [ ] List wiki hubs / design docs that describe changed behavior
- [ ] Typical hubs by domain:
  - Catalog: `카탈로그-매칭`, `카탈로그-resolve-cascade`, `스키마-카탈로그`
  - Trust: `Trust-Watch`, `Ops-푸시-EAS`
  - Habits: `알람-체크인`
  - Backend: `RPC-API`, `보안-RLS`, `Edge-Functions`, `스키마-유저-도메인`
  - Cross: `키-결정-KD`, `제품-개요`, `아키텍처-개요`

### 2. Update or propose

- [ ] Factual changes reflected in wiki **or** new note with `status: review` proposed
- [ ] Design docs under `docs/` updated when they are the working SoT for an in-flight design
- [ ] No invented KD numbers — ask user or mark review (KD-A14)
- [ ] MOC / graph links considered if new hub created (structure refresh optional)

### 3. Stale graph handling

- [ ] If `graphify-out/GRAPH_REPORT.md` commit ≠ HEAD and hubs were edited: note in summary
- [ ] Do **not** require API-key semantic graph rebuild for routine gates (NG6)
- [ ] Structure-only refresh may be scheduled separately; do not block ship solely on graph rebuild if wiki text is correct

### 4. Agent skill docs

- [ ] If role Owns or hard-constraints changed, `_shared` / skill text updated in the same scaffolding PR stream
- [ ] API skill key placement still overridden by `hard-constraints.md` until PR-A2b lands

### 5. Process

- [ ] Findings use review Status grammar
- [ ] Distinguishes “docs missing” (open) vs “docs updated, graph lag OK” (informational)

---

## Severity guide

| Severity | Examples |
|----------|----------|
| critical | Rare — e.g. shipping behavior that contradicts published legal/privacy hub without any note |
| high | RPC/schema change with zero wiki/design update and no review note |
| medium | Behavior change with outdated hub left as if still true |
| low | Minor wording; missing cross-link |
| informational | Graph stale but code+wiki already aligned |

---

## Execution notes

1. Wiki path ownership: any role may **propose**; parent owns G-DOCS acceptance.
2. Prefer small, factual hub edits over essay rewrites.
3. Coordinate with G-LEGAL when claim language in hubs changes.

---

## Related

- `../wiki-first.md` (stale graph policy)
- `vita-guard-doc/wiki/인덱스 (MOC).md`
- `graphify-out/GRAPH_REPORT.md`
- `CLAUDE.md` knowledge loading rules
