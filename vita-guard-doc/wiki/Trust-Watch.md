---
title: Trust-Watch
tags: [trust, issues, push]
status: active
updated: 2026-08-04
---

# Trust-Watch

> 식약처 계열 이슈 수집 → 제품 링크 → tiered UI. **원격 푸시는 Confirmed만.**

## Tiers (KD25)

| Tier | 조건 (요지) | UX | Push |
|------|-------------|-----|------|
| **Confirmed** | `exact_report_no`≥0.95 또는 `exact_barcode`≥0.99 또는 `manual` (KD23) | 강한 배지 + 출처 | Yes (watch on) |
| **Possible** | e.g. `name_brand`≥0.80 + manufacturer_matched | 약한 카피 “미확인 가능 매칭” | **No** (in-app only) |

스토어 카피 (KD31): “공표 모니터링 + 가능 매칭 안내”. **“모든 회수 즉시 알림” 금지.**

## Pipeline

```text
pg_cron → issues-sync (adapter) → upsert issues
  → link products (ordered methods + confidence)
  → enqueue issue_notifications (strict Confirmed filters)
  → issue-push: claim_issue_notifications (SKIP LOCKED)
  → Expo Push batches ≤100 → deep link
```

## Suppress rules
- Possible-only / low confidence
- `watch_enabled=false`
- issue `resolved`
- no device → defer / expire 7d
- max attempts ≥5

## link_method enum
`exact_report_no` | `exact_barcode` | `name_brand` | `llm` | `manual`

Ops manual link: `scripts/manual-link-issue.ts` (service role).

## UI
- Product detail / stack: Trust badges (`widgets/trust-badge`)
- Flag: `ff_push_trust` (false until EAS QA)

## 관련
- [[Edge-Functions]] · [[스키마-카탈로그]] · [[Ops-푸시-EAS]] · [[키-결정-KD]] · [[인덱스 (MOC)]]
