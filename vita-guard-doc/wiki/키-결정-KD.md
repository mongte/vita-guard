---
title: 키-결정-KD
tags: [architecture, decisions]
status: active
updated: 2026-08-04
---

# 키-결정-KD

> Design Key Decisions (KD1–KD31). 구현·리뷰 시 “왜 이렇게?” 빠른 참조.

| # | Decision | Choice |
|---|----------|--------|
| KD1 | Client | **Expo SDK 54** + EAS; 바코드 `expo-camera` `CameraView` |
| KD2 | Nav / structure | **Expo Router + FSD-lite** |
| KD3 | Backend | Supabase `fxmxhcyfkokagplitdgi` |
| KD4 | Catalog intelligence | **DB-first; LLM assist only** |
| KD5 | Scheduler | **pg_cron + pg_net → Edge** + Vault |
| KD6 | Search | **pg_trgm primary + FTS** `search_tsv` (`simple`) |
| KD7 | Matching confirmation | **스택 추가 전 사용자 확인 필수** |
| KD8 | Alarms vs Trust | 복용=**로컬**; 이슈=**Expo Push** |
| KD9 | PKs | Internal UUID + `product_source_links` |
| KD10 | Catalog size | full dump + quality flags (약관 허용 시) |
| KD11 | Photos | 선택 Storage; 매칭 후 삭제 기본 |
| KD12 | Monetization | MVP 제외 |
| KD13 | Legal posture | 건강정보 + 습관 가드; 고정 면책 |
| KD14 | Language | UI 한국어; 코드 영어 |
| KD15 | Monorepo | pnpm workspaces |
| KD16 | Client data | TanStack Query v5 |
| KD17 | Validation | zod at boundaries |
| KD18 | Testing | Adapter unit + SQL RLS in CI |
| KD19 | LLM match-assist | **기본 off** (`ff_llm_match_assist=false`) |
| KD20 | Catalog exposure | **RPC-only** (client `products` SELECT 없음) |
| KD21 | Check-in | **Model A:** 아이템×로컬일 1회 taken |
| KD22 | Raw retention | **90일** 후 null |
| KD23 | Issue auto-push | `exact_report_no`≥0.95 또는 `exact_barcode`≥0.99 또는 `manual` |
| KD24 | Auth MVP | **Email OTP 6자리** primary; magic link secondary |
| KD25 | Trust UX tiers | **Confirmed** (push) + **Possible** (in-app only) |
| KD26 | Alarm clock | Device local wall clock; `profiles.timezone` → `taken_on` |
| KD27 | DEFINER owner | Role **`definer_role`** (not over-privileged postgres) |
| KD28 | Feature flags | **`public.app_config`** + RPC `get_app_config` |
| KD29 | Anon search | **`ff_anon_search = false` hard OFF** |
| KD30 | Dose interval | Structured min-interval on stack (+ catalog guidance) |
| KD31 | Trust store copy | Narrow: “공표 모니터링 + 가능 매칭 안내” |

## 관련
- [[제품-개요]] · [[카탈로그-매칭]] · [[Trust-Watch]] · [[보안-RLS]] · [[인덱스 (MOC)]]
- 원본: `raw/docs/design.md` Key Decisions
