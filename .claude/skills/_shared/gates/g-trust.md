# G-TRUST — Trust Watch / push gate checklist

| Field | Value |
|-------|--------|
| **Gate ID** | G-TRUST |
| **Kind** | Checklist (not a full skill) |
| **Output** | `review_file` using `../review-status-grammar.md` |
| **Blockers** | Possible-tier remote push; open **KD31** / Confirmed-only violations (critical/high) |
| **Writer** | Parent session inline, or depth-1 `general-purpose` leaf (not `explore`) |

Design ref: `docs/design-vita-guard-role-agents.md` §4.4.5, §4.4.7; KD23, KD25, KD31.

---

## Triggers

- Issue ingest / linking tiers (`issues-sync`, issue link adapters)
- Outbox / push claim (`issue-push`, `issue_outbox`, `issue_push` adapters)
- Trust badge UI or push-register feature
- Threshold changes for Confirmed vs Possible
- Store listing / marketing copy about recalls or push
- Suppress rules, SKIP LOCKED claim path, deep links into Trust UI

---

## Checklist

### 1. Confirmed-only remote push (KD23 / KD25)

- [ ] Remote push eligibility is **Confirmed only**
- [ ] **Possible** tier is **not** enqueued for remote push
- [ ] In-app Trust UI may show Possible with clear tier labeling — but **no** Possible push
- [ ] No code path that “temporarily” pushes Possible for QA in production config

**Finding pattern:** Possible push path → **Severity: critical**, Gate: G-TRUST.

### 2. Thresholds & suppress rules

- [ ] Linking / confirmation thresholds not lowered without KD update + G-LEGAL + G-SEC
- [ ] Suppress rules preserved or intentionally documented if changed
- [ ] SKIP LOCKED (or equivalent claim) semantics preserved if outbox claim touched

### 3. Copy & store honesty (KD31)

- [ ] No store or in-app copy claiming “모든 회수 즉시 알림” or universal instant recall alerts
- [ ] Push notification copy does not over-promise coverage or medical outcome
- [ ] Trust badge strings do not imply medical safety scores (also KD13)

### 4. Product linking & identity

- [ ] Issue ↔ product linking tiers documented; no silent upgrade Possible → Confirmed without rules
- [ ] Catalog product identity changes hand off to catalog when needed
- [ ] Deep links land on correct Trust / product surfaces

### 5. Keys & APIs

- [ ] MFDS issue calls (I0490) use server/Edge/scripts keys only (hard-constraints override)
- [ ] No secrets in push payloads or logs

### 6. Process

- [ ] Findings use review Status grammar
- [ ] Dual-review on shared `adapters/types.ts` / `adapters/index.ts` if touched (catalog ack)

---

## Severity guide

| Severity | Examples |
|----------|----------|
| critical | Possible-tier remote push; Confirmed filter removed |
| high | KD31-violating store copy shipping; threshold drop without KD |
| medium | Deep link wrong screen; suppress rule regression without user impact path |
| low | Copy clarity; telemetry gap |
| informational | Future hardening |

---

## Execution notes

1. Prefer evidence from `issue-push` / outbox eligibility code and push QA docs (`docs/qa-push.md` if present).
2. Write `review_file`; block on open critical/high.
3. Legal-adjacent copy may also need **G-LEGAL** — do not skip if marketing strings changed.

---

## Related

- `../hard-constraints.md` (KD8, KD23, KD25, KD31)
- Role owns: `vita-trust` (when shipped)
- Wiki: `Trust-Watch`, `Ops-푸시-EAS`, `Legal-컴플라이언스`
