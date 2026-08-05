# G-LEGAL — Engineering legal / compliance gate

| Field | Value |
|-------|--------|
| **Gate ID** | G-LEGAL |
| **Kind** | Checklist (not a full skill) |
| **Output** | `review_file` using `../review-status-grammar.md` |
| **Blockers** | Unreviewed claim language; open critical/high compliance findings |
| **Authority** | **Engineering review only — not legal counsel** (KD-A7, NG4) |
| **Writer** | Parent session inline, or depth-1 `general-purpose` leaf (not `explore`) |

Design ref: `docs/design-vita-guard-role-agents.md` §4.4.7, KD13, KD29, KD31.

---

## Scope boundary (important)

This gate is an **engineering compliance checklist** for Vita Guard product posture:

- Non-medical device positioning
- Consent / privacy surfaces engineers own in code
- Store listing and in-app disclaimer consistency with KD

It does **not** replace attorney review, counsel sign-off, or formal privacy impact assessments. Escalate to a human maintainer (and counsel workflow when available) for:

- Novel data processors or cross-border transfer questions
- Material terms/privacy policy rewrites
- Regulatory classification questions

Default human owner until counsel workflow: **repo maintainer** (OQ3).

---

## Triggers

- Privacy / terms / consent / disclaimer UI or copy
- Store listing text (App Store / Play) about health, recalls, or push
- New third-party processor or analytics SDK
- Health-adjacent claims, “safety score,” diagnosis-like UX
- New `source_system` attribution shown to users
- Anon search / `ff_anon_search` enablement path (KD29)
- Account delete / data export user-facing promises
- Localization that changes claim meaning (i18n user-facing strings)

---

## Checklist

### 1. Non-medical / non-diagnostic (KD13)

- [ ] No diagnosis, treatment, cure, or interaction “safety score” product claims
- [ ] Check-in / habits copy is not medical dosing advice
- [ ] DSLD structure/function text not presented as 식약처 기능성

### 2. Trust & marketing honesty (KD31)

- [ ] No “모든 회수 즉시 알림” (or equivalent universal instant-recall claim)
- [ ] Push/marketing aligned with Confirmed-only remote push (cross-check G-TRUST)

### 3. Consent, privacy, account

- [ ] Consent surfaces present where new sensitive processing is introduced
- [ ] Privacy/terms links not removed from account/onboarding without replacement
- [ ] Account-delete UX matches backend capability (no false “fully erased” if residual holds)

### 4. Feature flags & anon (KD29)

- [ ] Anon search remains hard-off unless KD29 + explicit legal path approved
- [ ] No silent enablement of broad public PII-adjacent search

### 5. Processors & attribution

- [ ] New external processors documented for human review
- [ ] User-visible source attribution accurate (MFDS / OFF / DSLD)
- [ ] `docs/legal/**` or wiki Legal hubs updated or flagged `status: review` when claims change

### 6. Process

- [ ] Findings use review Status grammar
- [ ] Open questions that need counsel marked `needs_decision` in parent notes (not fake legal approval)

---

## Severity guide

| Severity | Examples |
|----------|----------|
| critical | Diagnostic medical claims shipping; KD29 anon search enabled without path |
| high | KD31 store lie; safety-score UI |
| medium | Missing disclaimer on new health-adjacent surface |
| low | Wording clarity; link placement |
| informational | Counsel follow-up recommended |

---

## Execution notes

1. Prefer wiki `Legal-컴플라이언스`, `docs/legal/**`, `docs/phase0-counsel-checklist.md` as evidence sources.
2. State explicitly in review summary: **engineering review only, not counsel**.
3. Coordinate with G-TRUST when push/recall copy changes; with G-DOCS when hubs need `status: review`.

---

## Related

- `../hard-constraints.md`
- `g-trust.md`, `g-docs.md`
- Wiki: `Legal-컴플라이언스`, `키-결정-KD`
