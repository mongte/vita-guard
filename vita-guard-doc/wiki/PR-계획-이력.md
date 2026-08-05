---
title: PR-계획-이력
tags: [design, pr-plan, archive, rollout]
status: active
updated: 2026-08-05
---

# PR-계획-이력

> 구 `docs/design.md` PR Plan 이관. **현재 코드 상태는 git history / migrations가 우선.**  
> 의존성·범위를 빠르게 떠올릴 때 사용.

## 원칙

- PR은 독립 리뷰·머지 가능하도록 쪼갬
- Track A **7–9 weeks** 목표; Track B(Phase 0 live MFDS)는 외부
- 바코드(PR5)는 스택(PR6) **하드 게이트 아님** (parallel)
- CI는 PR1부터

## PR 목록

| PR | Title (요지) | Depends |
|----|--------------|---------|
| **PR0** | Phase 0 MFDS audit + fixtures | — (// PR1–2a; **blocks live seed**) |
| **PR1** | Expo scaffold, email OTP, pnpm, CI | — |
| **PR2a** | Catalog + issues schema, RLS deny-by-default | — |
| **PR2b** | User domain + intake uniques + RLS | PR2a |
| **PR2c** | `definer_role` RPCs + SQL tests | PR2b |
| **PR3** | Adapters, seed, catalog-sync incremental | PR2c; live MFDS after PR0 |
| **PR4** | Search + product detail UI (RPC) | PR1, PR2c, PR3 fixtures |
| **PR5** | Barcode scan path | PR4 (soft for confirm sheet) |
| **PR6** | Stack + Home Today | PR4 + PR2c (PR5 optional) |
| **PR7** | Local alarms + Model A check-in + interval | PR6 |
| **PR8** | Issues sync + tiered Trust UI (**no push**) | PR2c, PR3, PR6 |
| **PR9** | Watch + Expo remote push | PR7, PR8 gate |
| **PR10a** | Pending + match-photos storage | PR4/5, PR6 |
| **PR10b** | Account delete + legal | PR2b, PR1 |
| **PR10c** | Observability + flags | PR1+ |
| **PR10d** | OCR optional (cut first if late) | PR5, PR4 |

## Dependency graph

```text
PR0 -.-.-> (gates live MFDS / Trust marketing) PR3
PR1 --> PR4 --> PR5 -.-> PR6
PR2a --> PR2b --> PR2c --> PR3 --> PR4 --> PR6 --> PR7 --> PR9
                              PR2c --------> PR8 ------> PR9
PR4/PR5/PR6 --> PR10a
PR1/PR2b --> PR10b
PR4/PR5 --> PR10d (optional)
```

## Track A 주차 (solo / small team)

| Weeks | PRs |
|-------|-----|
| 1 | PR0 start + PR1 + PR2a/2b |
| 2 | PR2c + PR3 fixtures |
| 2–3 | PR4 + PR6 // PR5 |
| 4 | PR5 finish + PR7 |
| 5–6 | PR8 (Trust UI, no push) |
| 6–7 | PR9 (push + EAS) |
| 7–9 | PR10a–c + polish; cut PR10d if late |

## Milestones (M)

| M | Deliverable |
|---|-------------|
| Phase0/PR0 | MFDS audit + fixtures |
| M0 | Expo + Auth + CI |
| M1 | Migrations + RLS + seed fixtures |
| M2 | Search + detail + perf baseline |
| M3 | Stack + Home Today |
| M4 | Barcode E2E |
| M5 | Local alarms + Model A |
| M6 | Issues + Trust UI |
| M7 | Watch + remote push |
| M8 | OCR / pending stretch |
| M9 | Legal, settings, account delete |

## 관련

- [[설계-대안-OQ]] · [[Phase0-MFDS]] · [[Ops-부트스트랩]] · [[인덱스 (MOC)]]
