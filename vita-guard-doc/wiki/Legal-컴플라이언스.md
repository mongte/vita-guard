---
title: Legal-컴플라이언스
tags: [legal, privacy, compliance]
status: review
updated: 2026-08-04
---

# Legal-컴플라이언스

> Draft stubs — **Not legal advice.** Counsel review before store submit. Korean-first.

## Posture (non-negotiable)
- 의료기기·진단·치료 앱 **아님**
- 공표/카탈로그 = 보고된 정보 + 출처
- Trust Confirmed: 사실 + source_url; Possible: 미확인 가능 매칭
- Push: Confirmed only (KD23/KD31)

## Documents (`raw/docs/legal/`)
| File | Purpose |
|------|---------|
| `raw/docs/legal/README.md` | Legal surface 인덱스 |
| `raw/docs/legal/privacy.md` | 개인정보처리방침 |
| `raw/docs/legal/terms.md` | 이용약관 |
| `raw/docs/legal/medical-disclaimer.md` | 고정 면책 |
| `raw/docs/legal/consent-matrix.md` | 화면 × 동의 시점 |
| `raw/docs/legal/kr-compliance-checklist.md` | PIPA/KR launch |
| `raw/docs/legal/privacy-labels.md` | Store data safety labels |
| `raw/docs/phase0-counsel-checklist.md` | Phase 0 counsel 체크리스트 |

## App wiring
- Settings → legal links + account delete
- Edge `account-delete` (user JWT; service role server-only)
- `profiles.disclaimer_accepted_at`

## Region / 국외 이전
Project region 확인 필수. ≠KR이면 국외 이전 고지 + legal basis before submit.

## Status
Counsel items (Phase 0 T1–T10 등) open → 이 노트 `status: review`.

## 관련
- [[제품-개요]] · [[Phase0-MFDS]] · [[보안-RLS]] · [[인덱스 (MOC)]]
