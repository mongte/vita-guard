# Legal / consent surface matrix

Design § Security & Privacy — **Legal / consent surface matrix**.  
Maps each disclosure to **screen** and **when**. Korea-first MVP.

| Consent / disclosure | Screen | When | Implementation notes |
|---------------------|--------|------|----------------------|
| **Health info disclaimer** | Onboarding + Settings (+ Login footer) | Before stack use; always visible in Settings | Fixed copy in `ko.legal`; store `profiles.disclaimer_accepted_at` on accept (onboarding PR) |
| **Health-adjacent personal info** | Sign-up / Privacy policy | Stack + intake purpose before/at account create | Privacy §2–3; email OTP path |
| **Optional photo** | Scan / pending | Before camera / upload | PR10a; delete-after-match default |
| **Push permission** | Settings + first watch enable | System prompt when enabling remote Trust push | Confirmed-only push (KD23) |
| **Local notification permission** | First alarm enable | System prompt + OS delay reliability copy | Dose = local only (KD8) |
| **국외 이전** (if applicable) | Privacy / sign-up | Before account create | Only if Supabase region ≠ KR — see checklist |
| **Account / data deletion** | Settings | User-initiated; confirm dialog | Edge `POST account-delete` + user JWT |
| **Source attribution** | Product detail / Trust | Always when catalog/issue data shown | `source_system` / source URL |
| **Terms of use** | Settings → 이용약관 | On demand; link at sign-up optional | `docs/legal/terms.md` · in-app legal route |
| **Privacy policy** | Settings → 개인정보처리방침 | On demand; link at sign-up recommended | `docs/legal/privacy.md` · in-app legal route |
| **Medical disclaimer (full)** | Settings → 면책 고지 | On demand | `docs/legal/medical-disclaimer.md` |

## Account delete UX contract

1. Settings → **계정 삭제** (signed-in only).  
2. Confirm dialog: irreversible; stack·intake·계정 삭제 명시.  
3. `POST /functions/v1/account-delete` with `Authorization: Bearer <access_token>`.  
4. On success: local `signOut`, clear session, leave Settings.  
5. On failure: show error; do not claim deletion completed.

## Sign-up minimal disclosures (MVP)

At login/OTP screens show:

- Short medical disclaimer (`ko.legal.disclaimer`)
- Optional deep-link later: privacy + terms (Settings always has full set)

## Post-MVP expansions

- Age gate 14+ explicit checkbox  
- Granular analytics consent if third-party analytics vendor added  
- Marketing push (out of scope MVP)

---

*Living table — update when new sensors/SDKs ship.*
