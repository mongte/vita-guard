---
title: 인덱스 (MOC)
tags: [moc, index]
status: active
updated: 2026-08-05
---

# 인덱스 (MOC)

> Vita Guard LLM Wiki 시작점. 관련 노트만 따라 읽고, `raw/` 전체를 매번 읽지 않는다.  
> **설계 SoT = wiki + `supabase/migrations` + 코드.** 구 `docs/design.md`는 폐기(2026-08-05).

## 질문에 답하기 전
1. `../graphify-out/GRAPH_REPORT.md` (있으면)
2. 이 MOC → 관련 hub 노트
3. 필요 시 코드 경로·마이그레이션만 핀포인트

## 제품·범위
- [[제품-개요]] — 두 축(My Stack / Trust Watch), Goals·Non-Goals, 법적 포지션
- [[키-결정-KD]] — KD1–KD31 요약
- [[Phase0-MFDS]] — 카탈로그 게이트, counsel open, fixtures
- [[설계-대안-OQ]] — 기각 대안, Open Questions, DoD, dual-track
- [[PR-계획-이력]] — PR0–PR10d 의존성·마일스톤 (이력)

## 아키텍처·모노레포
- [[아키텍처-개요]] — DB-first, Client↔Supabase↔MFDS
- [[모노레포-구조]] — apps/mobile, supabase, scripts
- [[모바일-FSD]] — FSD-lite 레이어·feature 맵

## 백엔드·데이터
- [[카탈로그-매칭]] — RPC-only match 파이프라인, pending
- [[카탈로그-resolve-cascade]] — offline JSON → DB → API → export bundle
- [[카탈로그-ko-localization]] — 해외 제품 서버 측 한국어 표시 (L0/L1)
- [[Trust-Watch]] — 이슈 링크 tier, Confirmed-only 푸시
- [[스키마-카탈로그]] — products / issues / links
- [[스키마-유저-도메인]] — stack, intake, devices, pending
- [[RPC-API]] — match_products, get_product_detail, get_my_stack_today, …
- [[Edge-Functions]] — catalog-sync, catalog-resolve, issues-sync, issue-push, account-delete
- [[보안-RLS]] — definer_role, RLS, service_role 금지

## 클라이언트 기능
- [[인증-Auth]] — Email OTP, returnTo, deep link
- [[알람-체크인]] — local 알람, Model A, min-interval
- [[Feature-Flags]] — app_config / ff_*

## Ops · Legal · QA
- [[Ops-부트스트랩]] — 원격 Supabase 부트스트랩·시드
- [[Ops-푸시-EAS]] — EAS push, claim outbox
- [[Legal-컴플라이언스]] — privacy/terms/면책, consent
- [[QA-체크리스트]] — alarms / push / perf
- [[관측성]] — Sentry, funnels, ingest_runs

## 원본 (raw, 수정 금지)
- `raw/README.md`
- `raw/docs/ops/*`, `raw/docs/legal/*`, `raw/docs/phase0-*`, QA/perf 등
- 주제별 상세 설계(유지): repo `docs/design-catalog-resolve-cascade.md`, `docs/design-catalog-ko-localization.md`
