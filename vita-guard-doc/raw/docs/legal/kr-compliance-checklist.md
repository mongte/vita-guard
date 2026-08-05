# KR compliance checklist (legal / PO-owned)

Korea-first Vita Guard MVP. **Not legal advice.**  
Supabase project: **`fxmxhcyfkokagplitdgi`**  
Dashboard: https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi

Use this list before store submit. Owners: PO + counsel; engineering implements technical rows.

## Infrastructure & 국외 이전

| # | Item | MVP requirement | Status |
|---|------|-----------------|--------|
| I1 | Supabase project | Target `fxmxhcyfkokagplitdgi` only for prod | ☐ |
| I2 | **Region confirm** | Dashboard → Project Settings → Infrastructure (or CLI). **Do not assume KR.** | ☐ |
| I3 | 국외 이전 고지 | If region ≠ Korea: explicit notice + legal basis **before** store submit; privacy §6 + sign-up | ☐ / N/A |
| I4 | Service role | Never in mobile bundle; Edge/cron/Vault only. CI greps mobile. | ☐ |
| I5 | Edge secrets | `account-delete` uses auto-injected `SUPABASE_*` + service role server-side only — see `supabase/functions/account-delete/README.md` | ☐ |

## Data retention & deletion

| # | Item | MVP requirement | Status |
|---|------|-----------------|--------|
| R1 | Active account | `intake_logs` retained while account active (habit history) | ☐ |
| R2 | Raw source payloads | ~90 day TTL then null (catalog pipeline) | ☐ (pipeline PR) |
| R3 | **After delete** | Immediate purge: profile, stack, intake, devices, pending, storage, outbox; auth user deleted | ☐ deploy `account-delete` |
| R4 | No residual | Post-delete: no stack/intake for that user_id | ☐ verify |
| R5 | In-app path | Settings → confirm → Edge JWT call | ☐ |

## Age & sensitive posture

| # | Item | MVP requirement | Status |
|---|------|-----------------|--------|
| A1 | 만 14세 미만 | Store rating 14+; no child accounts MVP | ☐ |
| A2 | Health-adjacent | Stack/intake treated as possible sensitive behavioral health-related info; privacy language explicit | ☐ counsel |
| A3 | Photos | Optional; private bucket; delete-after-match default | ☐ PR10a |

## Product claims & Trust

| # | Item | MVP requirement | Status |
|---|------|-----------------|--------|
| C1 | Not medical device | No diagnosis/treatment claims in UI/store | ☐ |
| C2 | Claims display | Reported info + source attribution | ☐ |
| C3 | Trust Confirmed | Factual notice + source_url; push eligible only per KD23 | ☐ |
| C4 | Trust Possible | Always “미확인 가능 매칭”; in-app only | ☐ |
| C5 | Store copy | Narrow: 공표 모니터링 + 가능 매칭 안내 (KD31) | ☐ |
| C6 | 공공데이터 재배포 | Phase 0 counsel: MFDS field cache + RPC display legality | ☐ PR0 |

## Privacy policy & labels

| # | Item | MVP requirement | Status |
|---|------|-----------------|--------|
| P1 | Privacy sections | Collection, purpose, retention, third parties (Supabase, Expo, Sentry), deletion, overseas transfer | ☐ draft in `privacy.md` |
| P2 | Terms | Service nature, disclaimers, account delete | ☐ draft in `terms.md` |
| P3 | Medical disclaimer | Fixed Korean copy in app + `medical-disclaimer.md` | ☐ |
| P4 | Store privacy labels | Map data types — see `privacy-labels.md` | ☐ |
| P5 | Operator identity | Business name, DPO/contact before submit | ☐ |
| P6 | Consent matrix | Screens wired per `consent-matrix.md` | ☐ partial (Settings + login) |

## Account delete technical gate

| # | Check | Done |
|---|-------|------|
| D1 | Function deployed to `fxmxhcyfkokagplitdgi` | ☐ |
| D2 | JWT required; user id from token only | ☐ code |
| D3 | Purge order documented + implemented | ☐ code |
| D4 | Storage `match-photos/{user_id}/` cleaned | ☐ code (bucket may ship PR10a) |
| D5 | Mobile confirm dialog + error handling | ☐ code |
| D6 | Manual QA: create user → data → delete → verify empty | ☐ |

## Third parties (update at launch)

| Vendor | Data | Region / DPA | Notes |
|--------|------|--------------|-------|
| Supabase | Auth, DB, Storage, Edge | **Confirm** | Project ref above |
| Expo | Build, OTA, Push API | Confirm | Push tokens |
| Sentry | Diagnostics (optional) | Confirm | `sendDefaultPii: false`; off without DSN |
| LLM (flag) | Rank/enrichment text only | Confirm | Off by default MVP |

## Sign-off

| Role | Name | Date |
|------|------|------|
| PO | | |
| Engineering | | |
| Counsel | | |

---

*Related: `docs/legal/*`, design § Security & Privacy, Edge `account-delete`.*
