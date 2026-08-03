# Legal surface (Korea-first stubs)

> **Status:** Draft stubs for engineer/PO review. **Not legal advice.**  
> Counsel must review before App Store / Play submit.  
> Language: **Korean-first** (UI · policy). Product: **건강정보 + 습관 가드** — not a medical device.

| Document | Purpose |
|----------|---------|
| [privacy.md](./privacy.md) | 개인정보처리방침 (수집·목적·보관·제3자·삭제·국외이전) |
| [terms.md](./terms.md) | 이용약관 |
| [medical-disclaimer.md](./medical-disclaimer.md) | 의료·건강 면책 고지 (고정 카피) |
| [consent-matrix.md](./consent-matrix.md) | Consent / disclosure surface matrix (screens × when) |
| [kr-compliance-checklist.md](./kr-compliance-checklist.md) | KR / PIPA-oriented launch checklist |
| [privacy-labels.md](./privacy-labels.md) | App Store / Play data safety labels map |

## Product posture (non-negotiable)

- Vita Guard는 **의료기기·진단·치료 앱이 아닙니다.**
- 식약처 등 공표·카탈로그 정보는 **보고된 정보**로 표시하며 출처를 귀속합니다.
- Trust Confirmed: 사실 고지 + 출처 링크. Possible: **미확인 가능 매칭**만.
- 원격 푸시는 Confirmed 링크만 (KD23/KD31).

## App wiring

- In-app: `apps/mobile` Settings → 법적 고지 링크 + 계정 삭제.
- Account purge: Edge `account-delete` (`supabase/functions/account-delete`).
- Full counsel-ready HTML hosting can replace in-app stubs later (same URLs in Settings).

## Supabase project

- Ref: **`fxmxhcyfkokagplitdgi`**
- Dashboard: https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi
- Region: confirm in Dashboard → Project Settings → Infrastructure.  
  If region ≠ Korea → enable **국외 이전** notice + legal basis (see checklist).
