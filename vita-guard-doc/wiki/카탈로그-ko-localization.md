---
title: 카탈로그-ko-localization
tags: [catalog, i18n, off, korea]
status: active
updated: 2026-08-05
---

# 카탈로그 한국어 로컬라이즈

> Korea-first: **표시 필드는 ko**, 번역은 **서버(resolve/ingest)**, 앱은 번역하지 않음.

## 원칙
- MFDS → `translation_status=native` (스킵)
- OFF/EN → L0(OFF ko 필드) → L1(glossary/템플릿) → (Phase2 LLM)
- 원문: `name_original` + raw_payload
- 기능성 claim 생성 금지 (ODbL attribution만)

## 파이프라인
`catalog-resolve` OFF hit → L0/L1 (`localize_product`) → L2 LLM if pending/partial (`llm_localize`) → `products` KO write → export bundle

## 현재 운영 (LLM 키 보류)
- **L0 + L1 only** — glossary·템플릿 강화됨 (`ingredient-glossary-ko.ts`)
- **원료 교육 KB** — `ingredient-profiles-ko.ts` (제품 유형·원료 안내, 식약처 기능성 아님)
- L2 LLM 코드는 있으나 키 없으면 자동 스킵

## Phase 2 ops (키 준비 후)
```bash
supabase secrets set CATALOG_LLM_API_KEY=...
pnpm catalog:localize:dry -- --limit 20
pnpm catalog:localize -- --limit 50
```

## 관련
- [[카탈로그-resolve-cascade]] · [[스키마-카탈로그]] · [[인덱스 (MOC)]]
- repo: `docs/design-catalog-ko-localization.md`
