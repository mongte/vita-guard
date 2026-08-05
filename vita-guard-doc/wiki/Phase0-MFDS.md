---
title: Phase0-MFDS
tags: [phase0, mfds, catalog, legal]
status: review
updated: 2026-08-04
---

# Phase0-MFDS

> 프로덕션 카탈로그 ingest 전 **차단 게이트**. 픽스처·방법론만 있고 live dump 완료를 주장하지 않음.

## 한눈에
- 문서: `raw/docs/phase0-mfds-audit.md`, counsel: `raw/docs/phase0-counsel-checklist.md`
- Fixtures: `scripts/fixtures/`
- Adapters: `supabase/functions/_shared/adapters/*` (`mfds_catalog`, `mfds_issues`, …)

## Exit criteria (요약)
1. MFDS / 식품안전나라 **이용약관** — 상용 캐시·재배포 합법성 (counsel)
2. **필드 커버리지** — 원천 → schema 맵 (이름, 제조사, 바코드, 섭취량, claims, ingredients, 신고번호)
3. **Stable external ID** (또는 composite + content hash)
4. 이슈 피드 join 키 · **report_no 카디널리티**
5. 샘플 페이로드 + claims 포함 시드 픽스처 커밋
6. Rate limit·볼륨 기록
7. Trust coverage metrics (샘플 N≥50): Confirmed % vs Possible % vs unlinked

**Coverage &lt; 20% Confirmed** 이면 스토어 카피를 “자동 푸시 중심”이 아닌 narrow copy로 유지 (KD31); Possible UI 필수 (KD25).

## Counsel open (T1–T10) — 추측 금지
약관 허용, rate limit, 출처 표기, 필드 재배포, raw 90일, 공표 본문 재게시, 스크래핑 금지, PII strip, 국외 이전, 스토어 카피. 상세는 audit 문서 표.

## Engineering stance (counsel 닫히기 전)
- No production live seed
- Fixtures + UI on synthetic data only
- “모든 회수 즉시 알림” 마케팅 금지

## Design rule
모든 외부 소스는 **adapters** 경유 (`supabase/functions/_shared/adapters/*`).

## 관련
- [[제품-개요]] · [[카탈로그-매칭]] · [[Trust-Watch]] · [[Legal-컴플라이언스]] · [[인덱스 (MOC)]]
