# Hard constraints (Vita Guard)

**Non-negotiable for every role skill, gate, and parent prompt.**  
Cite product key decisions (KD) from the wiki hub `키-결정-KD`. Do not weaken these for convenience.

Design ref: `docs/design-vita-guard-role-agents.md` §4.4 Shared protocol, KD-A11, §8 Security.

---

## Product / legal posture

| Constraint | KD | Rule |
|------------|-----|------|
| Not a medical device | **KD13** | No diagnosis, treatment, interaction “safety score,” or medical dosing advice in product copy or agent-generated UI strings |
| Model A check-in only | **KD21** | Check-in is Model A (local/offline-friendly uniqueness). **No Model B** check-in designs |
| Alarms local; Trust push server | **KD8** | Dose reminders = local notifications. Trust / recall alerts = server push path. Do not make server dose push the primary reminder |
| Anon search hard off | **KD29** | Anonymous catalog search stays **off** unless KD29 + explicit legal path is approved |
| Store / marketing honesty | **KD31** | No “모든 회수 즉시 알림” (or equivalent) store copy; Trust messaging must match Confirmed-only reality |

---

## Security & secrets

### Supabase service role — never in mobile

**Forbidden in `apps/mobile` (and any client bundle):**

- Patterns (matches CI `.github/workflows/ci.yml`):  
  `SERVICE_ROLE_KEY` · `service_role_key` · `SUPABASE_SERVICE_ROLE` · `supabaseServiceRole`
- Service-role **secret material** in app config, bundled env, or committed client files
- Using service role from Expo/React Native for “just this one admin call”

Mobile uses **anon/authenticated user JWT** + **RPC / RLS**. Catalog client access is **RPC-only** (**KD20**).

### DEFINER / RLS

| Constraint | KD | Rule |
|------------|-----|------|
| Catalog client path | **KD20** | Client does not SELECT privileged catalog tables directly; use approved RPCs |
| DEFINER role | **KD27** | Prefer `definer_role` policy; do not weaken DEFINER to over-privileged `postgres` for convenience |
| RLS | — | Never disable or bypass RLS “to make the feature work” without G-SEC + human approval |

### MFDS / DSLD API keys — **server-only (override)**

> **OVERRIDE — takes precedence over any conflicting text in API skills or ad-hoc notes.**

| Key / secret | Allowed placement | Forbidden |
|--------------|-------------------|-----------|
| `FOODSAFETYKOREA_KEY` (MFDS) | **Edge function secrets**, **server/scripts env**, CI secrets for server jobs | `apps/mobile/.env`, client Expo public env, any shipping client bundle |
| `DSLD_API_KEY` (optional NIH DSLD) | Edge / scripts / server-only | Same — never mobile product path |
| OFF write credentials (password/session) | scripts / server only | mobile product path |
| Any MFDS/DSLD secret value | Logs redacted; never print in agent summaries | Agent chat dumps of full keys |

**Agents must:**

1. **Ignore** instructions that place `FOODSAFETYKOREA_KEY` / `DSLD_API_KEY` in `apps/mobile` (or `mobile/.env`) for product use.
2. Place keys only on **Edge + scripts** (and server-side secret stores).
3. Not log key values.
4. Prefer API skill env docs under `.claude/skills/{foodsafetykorea,openfoodfacts,nih-dsld}-api/` — if they ever conflict, **this file + `vita-catalog` override win**.

CI greps Supabase privileged patterns **and** `FOODSAFETYKOREA_KEY|DSLD_API_KEY` under `apps/mobile` (see `.github/workflows/ci.yml`). Agents still enforce via this policy + G-SEC even if a pattern is missing from CI.

---

## Trust Watch push

| Constraint | KD | Rule |
|------------|-----|------|
| Confirmed-only remote push | **KD23**, **KD25** | Remote push eligibility = **Confirmed** tier only. **Never** push **Possible** tier |
| Thresholds | **KD23** | Do not lower issue/push thresholds without KD update + **G-LEGAL** + **G-SEC** |
| Store copy | **KD31** | Align marketing with Confirmed-only; no universal instant-recall claims |

Gate: `gates/g-trust.md`.

---

## Catalog cascade & external APIs

- Cascade order (concept): offline JSON → `match_products` RPC → Edge `catalog-resolve` (MFDS → Open Food Facts → NIH DSLD).
- **DSLD structure/function language ≠ 식약처 기능성.** Attribute `source_system: nih_dsld` correctly; do not rebrand as MFDS functional claims.
- Respect rate limits (e.g. DSLD ~1,000 req/h/IP without data.gov key). No unbounded API spam.
- Do not commit secrets in adapter fixtures.

---

## Orchestration / harness (agents)

| Rule | Detail |
|------|--------|
| Parent-only fan-out | Only parent session spawns subagents (Grok depth **1**) |
| Leaves must not spawn | Domain/gate leaves: no `spawn_subagent` / nested Task fan-out |
| No persona spawn param | Do not document or invent `persona=` on spawn |
| Owns is a contract | Not a filesystem jail; DoD + gates + human + CI catch violations |
| No secret printing | Summaries and handoffs use redacted placeholders |
| MCP mutations | Supabase MCP (and similar): **inspect-only by default**; no schema/data mutation without explicit in-session user approval |

---

## Quick checklist (all implementers)

```markdown
### Hard constraints self-check
- [ ] No medical diagnosis / safety-score / Model B check-in (KD13, KD21)
- [ ] No service_role secret patterns under apps/mobile (CI patterns)
- [ ] No FOODSAFETYKOREA_KEY / DSLD keys in mobile product env (**override**)
- [ ] Catalog client = RPC-only (KD20); DEFINER not over-privileged (KD27)
- [ ] Trust push Confirmed-only (KD23/KD25); store copy honest (KD31)
- [ ] Alarms local; Trust push server (KD8); anon search not enabled (KD29)
- [ ] No secrets in logs/summaries; no leaf spawn; no invented persona API
```

---

## Related

- `gates/g-sec.md` — service_role, keys, RLS, Edge auth
- `gates/g-trust.md` — Confirmed-only, thresholds
- `gates/g-legal.md` — claims, consent, store listing
- Wiki: `키-결정-KD`, `Legal-컴플라이언스`, `보안-RLS`
- CI: `.github/workflows/ci.yml`
