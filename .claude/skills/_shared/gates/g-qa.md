# G-QA — Quality / user-visible feature gate

| Field | Value |
|-------|--------|
| **Gate ID** | G-QA |
| **Kind** | Checklist (not a full skill) |
| **Output** | `review_file` using `../review-status-grammar.md` |
| **Blockers** | Failed **CRITICAL** checklist items still `Status: open` |
| **Writer** | Parent session inline, or depth-1 `general-purpose` leaf (not `explore`) |

Design ref: `docs/design-vita-guard-role-agents.md` §4.4.7.

---

## Triggers

- User-visible feature complete (or claimed complete) for ship
- Alarms / check-in / min-interval changes
- Scan / search / product detail dual-view
- Trust badge / push registration UX
- Auth deep links, onboarding, i18n KO strings
- Any task card listing `G-QA` in `gates_required`

---

## Checklist (adapt to feature)

### 1. Acceptance criteria

- [ ] Every task-card / handoff `acceptance_criteria` item is verified or explicitly deferred with owner
- [ ] No “works on my machine” without stating environment (simulator / device / staging)

### 2. Platform / build hygiene

- [ ] Lint / typecheck for touched packages (`pnpm --filter mobile` etc.) clean or failures explained
- [ ] No debug-only UI left enabled for production paths
- [ ] Feature flags default-safe

### 3. Domain smoke maps

Use the matching QA doc when the surface was touched:

| Surface | Doc / focus |
|---------|-------------|
| Local multi-dose alarms | `docs/qa-local-alarms.md` — wall-clock, min-interval, permission UX, cancel on stack change |
| Check-in Model A | uniqueness, offline queue, no Model B |
| Push / Trust | `docs/qa-push.md` — Confirmed path only; deep link |
| Phone E2E | `docs/qa-phone-e2e.md` when full device pass required |
| Catalog resolve UI | miss reasons, offline → online fallthrough, barcode edge cases |
| Product dual view | summary \| detail toggle, a11y of segments |

### 4. Habits-specific (if dose-alarms / check-in / stack-today alarm hooks)

- [ ] Alarms remain **local** (KD8) — not server dose push as primary
- [ ] Min-interval enforced
- [ ] Permission denied / limited UX is recoverable
- [ ] `use-stack-mutations` alarm cancel/reconcile paths tested if touched

### 5. Trust / catalog-specific

- [ ] Badge does not invent Confirmed when Possible
- [ ] Client does not call privileged catalog tables (RPC-only)
- [ ] i18n KO strings present for new user-visible copy

### 6. Regression & a11y (minimum)

- [ ] Happy path + one failure path exercised
- [ ] Critical controls have accessible labels (buttons, toggles)
- [ ] No crash on empty / loading / error states for touched screens

---

## Severity guide

| Severity | Examples |
|----------|----------|
| critical | Data loss; wrong dose times; crash on primary path; push to wrong eligibility in QA build meant for prod config |
| high | Broken permission recovery; dual-view state corruption; auth deep link fail |
| medium | Copy/i18n missing; secondary empty state |
| low | Polish, non-blocking layout |
| informational | Follow-up test debt |

Mark checklist failures as findings; **CRITICAL** open findings block ship.

---

## Execution notes

1. Prefer device/simulator evidence notes in `review_file` summary.
2. Do not claim full phone E2E unless checklist or task requires it.
3. Security/Trust legal issues found during QA → open findings under G-SEC / G-TRUST / G-LEGAL as appropriate (or hand back to parent to re-gate).

---

## Related

- `docs/qa-local-alarms.md`, `docs/qa-push.md`, `docs/qa-phone-e2e.md`, `docs/perf-baseline.md`
- `../hard-constraints.md` (KD8, KD21)
- Roles: mobile, habits, trust, catalog
