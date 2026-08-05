---
title: 설계-대안-OQ
tags: [design, alternatives, open-questions, archive]
status: active
updated: 2026-08-05
---

# 설계-대안-OQ

> 구 `docs/design.md`에서 이관. **구현 SoT는 코드·마이그레이션·다른 wiki hub.**  
> “왜 이 스택/패턴인가”·미결 PO 항목·MVP DoD 체크용.

## Alternatives (요약)

| # | 옵션 | 결과 |
|---|------|------|
| 1 | 스캔마다 LLM 1차 해석 | **Rejected** — rank/pending만 |
| 2 | OpenSearch / Typesense | **Defer** — trgm/FTS 실패 시 |
| 3 | 외부 worker fleet | **MVP:** Edge + pg_cron; timeout 시 재검토 |
| 4 | Bare RN vs Expo | **Expo SDK 54** + EAS |
| 5 | 서버 스케줄 복용 푸시 | **Rejected** — 복용=로컬 알람 |
| 6 | best match 자동 스택 추가 | **Rejected** — 확인 필수 |
| 7 | `products` PostgREST SELECT | **RPC-only** (KD20) |
| 8 | Realtime issues | **Defer** — refetch + push |
| 9 | 온디바이스 catalog subset | **Out of scope MVP** |
| 10 | Firebase vs Supabase | **Supabase** (RLS·FTS·DEFINER) |
| 11 | OneSignal/raw FCM | **Expo Push** (outbox 스키마 유지 가능) |
| 12 | Local-first DB | **Defer** — check-in offline queue만 |

## Open Questions

### Resolved

| # | Decision |
|---|----------|
| OQ1 | 브랜드 **Vita Guard**; scheme **`vitaguard`** |
| OQ2 | **`ff_anon_search` OFF** (KD29) |
| OQ3 | 약관 허용 시 full dump + quality flags (KD10) |
| OQ10 | 구조화 `min_interval_hours` MVP (KD30) |
| OQ11 | Trust 스토어 카피 좁게 (KD31) |
| OQ12 | 프로젝트 **`fxmxhcyfkokagplitdgi`** |

### Still open (PO / legal)

| # | Question |
|---|----------|
| OQ4 | OCR 엔진 (Vision / ML Kit / cloud) |
| OQ5 | Social login 타이밍 |
| OQ6 | Pending UX 깊이 |
| OQ7 | 모네타이제이션 (free watch limit?) |
| OQ8 | Expo 업그레이드 cadence |
| OQ9 | Trust 세부 문구 legal polish |

## Dual-track rollout

| Track | Scope | Note |
|-------|-------|------|
| **A — App UX** | scaffold→fixtures→search/stack/alarms/Trust UI/push | ~7–9주 dogfood; synthetic issues OK |
| **B — Production MFDS** | Phase 0 exit, live adapters, coverage | 외부 의존; live seed 전 차단 |

Trust 스토어 카피는 Track B와 무관하게 **좁은 카피 고정** (KD31).  
마일스톤 M0–M9 매핑·주차별 PR은 [[PR-계획-이력]].

## Risks (상위)

MFDS 약관·join 불안정·Trust hollow/false-neg·오등록·Confirmed 오푸시·로컬 알람 OS 실패·Phase0 slip.  
완화: [[Phase0-MFDS]] · [[Trust-Watch]] · confirm 필수 · dual-track.

## DoD MVP (체크리스트)

- [ ] Expo SDK 54 EAS iOS/Android
- [ ] CI lint/tsc (+ RLS 테스트 목표)
- [ ] Email OTP primary; two-user isolation
- [ ] Pending: user cannot promote
- [ ] Claims/ingredients fixtures + detail UI
- [ ] Seed + `docs/perf-baseline.md` p95 또는 waiver
- [ ] `match_products` exclusive + case-insensitive fuzzy tests
- [ ] RPCs `definer_role`; no client SELECT on `products`
- [ ] Detail에 `raw_payload` 없음; Trust confirmed+possible
- [ ] Confirmed-only push; local dose alarms
- [ ] Account delete purge; legal surface
- [ ] No service_role in mobile (CI grep)
- [ ] Phase 0 exit 전 production Trust marketing 금지

## 관련

- [[키-결정-KD]] · [[제품-개요]] · [[PR-계획-이력]] · [[인덱스 (MOC)]]
