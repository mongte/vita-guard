# Vita Guard — 영양제 인텔리전스 앱 (Design Document)

| Field | Value |
|-------|-------|
| **Title** | Vita Guard Technical & Product Design |
| **Author** | design-doc-writer |
| **Date** | 2026-08-03 |
| **Status** | Draft rev.4 — PO OQ answers incorporated (OQ2/10/11/12); implementation-ready |
| **Codename / Repo** | Vita Guard · workspace `vita-guard` (greenfield) |
| **Market** | Korea-first consumer (건강정보 + 습관 가드). **Not** a medical device / diagnosis / treatment product |
| **Client** | React Native via **Expo SDK 53** (managed + EAS dev builds) |
| **Backend** | Supabase project **`fxmxhcyfkokagplitdgi`** (Postgres, Auth, RLS, Storage, Edge, pg_cron) |

---

## Overview

Vita Guard는 한국 소비자가 **건강기능식품(영양제)** 을 안전하고 꾸준히 관리하도록 돕는 모바일 앱이다. MVP는 두 축으로 시작한다.

1. **My Stack (내 영양제 스택)** — 제품 식별(바코드 / 검색 / 선택적 OCR), 카탈로그 기반 구조화 정보(1일 섭취량, 기능성·효능 표시, 복용 시점·간격, 복용 시작일 기준 기간), 로컬 알람 + 체크인.
2. **Trust Watch (평가·이슈 모니터링)** — 식약처(MFDS) 계열 이슈(회수, 판매중지, 부적합 등)를 주기적으로 수집·제품에 연결한다. UI는 **tiered Trust** (Confirmed / Possible match)를 제공하고, **원격 푸시는 Confirmed 링크만** 허용한다.

핵심 아키텍처 베팅은 **DB-first catalog intelligence**다. 폰은 식별자(바코드·텍스트·OCR 토큰)만 추출하고, 제품 본문·이슈 상태는 Supabase에 둔다. LLM은 매칭 보조·미등록 제품 enrichment에만 쓰며, 1차 해석 경로가 아니다. 스케줄러가 카탈로그·이슈를 갱신한다. 제품 법적 포지션은 **건강 정보 + 습관 지원**이며, 고정 면책 고지가 필수다.

**카탈로그 접근은 RPC 전용**이다 (`match_products`, `get_product_detail`, `get_my_stack_today` — 모두 `SECURITY DEFINER`, owner = `definer_role`). 모든 `public` 테이블에 RLS. 체크인은 **스택 아이템당 로컬 달력일 1회(Model A)**. Auth MVP는 **이메일 OTP(6자리) 인앱** (매직링크는 secondary).

이 문서는 제품 범위, 기술 스택, 스키마(마이그레이션 가능 SQL), 매칭·이슈 파이프라인, 보안/RLS, 관측, 롤아웃, 그리고 구현용 PR 계획을 엔지니어가 empty repo에서 바로 쪼갤 수 있는 수준으로 정의한다.

---

## Background & Motivation

### 문제

한국 소비자는 여러 영양제를 동시에 복용하지만 다음 도구가 약하다.

| 영역 | 현실 |
|------|------|
| **Identity** | 동일 제품의 표기 변형, 라벨 검색 어려움, 바코드 커버리지 불완전 |
| **Habit** | “언제부터 먹었지?”, “오늘 먹었나?”, 오프라인에서도 울리는 리마인더 |
| **Trust** | 식약처 회수·판매중지·부적합 정보는 공개되어 있으나 “내가 먹는 것”에 자동 연결되지 않음 |

기존 대안은 이커머스 검색, KR 규제 데이터 없는 일반 알약 트래커, 또는 병 사진 전체를 LLM으로 해석하는 방식(느림·비쌈·구조화 사실 불안정)에 치우쳐 있다.

### 현재 상태

Greenfield. 프로덕션 코드·스키마·인프라 없음. 워크스페이스에는 본 설계 계열 초안(`docs/design.md`)만 존재.

### 설계가 풀어야 할 pain points

| Pain | Design response |
|------|-----------------|
| LLM 1차 해석 시 환각·비용 | DB-first; LLM은 rank assist / pending enrichment만 |
| 규제 데이터 지속 변경 | `catalog-sync`, `issues-sync` + `ingest_runs` 감사 |
| 외부 ID·필드 불안정 | Source **adapters** + internal UUID PK + `product_source_links` |
| 건강 인접 데이터 민감도 | 스택/로그 owner-only RLS; 사진 선택·삭제; 면책 |
| 오프라인 습관 UX | 복용 알람은 **로컬 알림**; 체크인은 온라인 시 동기화 |
| 대량 스크래핑·재배포 위험 | RPC-only + per-user rate limits + 잔여 scrape 리스크 명시; raw 90일 TTL |
| Trust 오탐 푸시 | Confirmed만 자동 푸시; Possible은 in-app only + 약한 카피 |
| Trust 미표시(false-negative) | Possible-match UI; Phase 0 coverage metrics; ops manual link |
| OS 알람 지연/실패 | Local notification reliability contract + 제품 카피 |

### Why DB-first

- p95 바코드/정확 이름 **&lt; 500ms**, fuzzy **&lt; 1.5s** — 인덱싱된 Postgres + 선택적 페이로드로만 달성 가능.
- 기능성 표시·용량·이슈 상태는 **출처 귀속**이 가능해야 Trust UI·법적 포지션이 성립한다.
- “매 스캔마다 병 전체를 LLM 해석”은 비용·지연이 스케일되지 않는다.

---

## Goals & Non-Goals

### Goals (MVP)

| ID | Goal | 제품 관점 |
|----|------|-----------|
| G1 | Expo RN + Supabase Auth (**이메일 OTP 인앱 primary**; 매직링크 secondary; Apple/Google post-MVP 기본) | 로그인·세션 |
| G2 | KR 건강기능식품 시드 카탈로그 + 검색 + 출처 표시 상세 (**claims/ingredients ingest 포함**) | “이게 뭐고 어디에 도움이 되는지” |
| G3 | 유저 스택: 추가, `started_at`, watch, Home “Today”, 제품 교체/비활성 | 내 스택 + 복용 기간 |
| G4 | 로컬 복용 알람 (**reliability contract**) + **구조화 최소 복용 간격** + 체크인 Model A | 리마인더 + 간격 가드 + 오늘 먹었나 |
| G5 | Issues sync + **tiered Trust UI** (Confirmed + Possible); 스토어 카피 좁게 (KD31) | 공표 모니터링·가능 매칭 안내 |
| G6 | `watch_enabled` + **Confirmed only** 원격 푸시 (보수적) | 스택 매칭 알림 |
| G7 | **바코드 스캔** → 매칭 파이프라인 (OCR은 stretch) | 사진/스캔 진입 |
| G8 | 미매칭 → `pending_products` + 사용자 확인 UX | “목록에 없음” |
| G9 | 법적 면책 고지 + 계정/데이터 삭제 (개인정보 포지션) | 스토어·컴플라이언스 |

### Non-Goals (MVP)

| Non-goal | Rationale |
|----------|-----------|
| 의료 진단, 임상 복용 조언, 상호작용 “안전 점수”를 임상 주장으로 제시 | 규제; 정보+습관 앱 |
| 성분 간 상호작용 그래프 (`interaction_rules`) | 오탐 위험 높음 |
| 리뷰 크롤링 / 평점 마켓플레이스 | ToS·법적; `product_ratings_snapshot` 없음 |
| 마켓플레이스/결제 | 제품 범위 밖 |
| 다국가 카탈로그 | Korea-first; 해외는 P3 |
| Bare RN (Expo로 충분하면) | 카메라·알림·OTA 속도 |
| 가족 공유 스택 / 실시간 협업 | Post-MVP |
| 슬롯별 multi-dose 체크인 (Model B) | 알람은 하루 여러 번 가능, 체크인은 일 1회 |
| 온디바이스 전체 카탈로그 / 임베딩 오프라인 검색 | 온라인 RPC only |
| Supabase Realtime for issues | 앱 오픈 시 poll + push |

### Phase 0 gate (프로덕션 카탈로그 전 차단 조건)

프로덕션 ingest를 신뢰하기 전에 **PR0 / Phase 0** 체크리스트를 완료한다. 스캐폴드·픽스처·UI는 mock으로 병행 가능.

1. **MFDS / 식품안전나라 API 이용약관** — 사용 허용, rate limit, 출처 표기, 제품 필드 재배포 가능 여부. **상용 앱 DB 캐시 합법성**은 counsel 메모 필수.
2. **필드 커버리지 감사** — 원천 필드 → 스키마 매핑 (제품명, 제조사, 바코드, 1일 섭취량, **기능성 원료→ingredients**, **기능성 내용→claims**, 품목제조신고번호 등). 자유 텍스트만 있으면 scalar 필드로 폴백 전략 명시.
3. **Stable external ID** — 갱신 후에도 유지되는 키. 없으면 composite + content hash.
4. **이슈 피드 형태** — 회수/판매중지/부적합과 제품 join 키; **report_no 카디널리티**(1 report_no → N products?).
5. **샘플 페이로드**(마스킹) + **claims 포함 시드 픽스처**를 `scripts/fixtures/`에 커밋.
6. Rate limit·볼륨 추정치를 `docs/phase0-mfds-audit.md`에 기록.
7. **Trust coverage metrics (샘플 N≥50 issues):** `% linkable Confirmed` vs `% Possible (name_brand≥0.80+manufacturer)` vs unlinked. 가설 표 기록.

**Exit criteria:** 필드맵 합의; adapter ≥100 정규화 row 픽스처; 약관이 RPC 노출 필드 저장을 막지 않음; 이슈 join 전략 선택; **coverage % 기록**. Confirmed coverage &lt; **20%** of sample이면 스토어 카피를 “자동 푸시 중심”이 아닌 “공표 모니터링 + 가능 매칭 안내”로 좁히고 Possible UI는 **필수 출시** (KD25).

**Design rule:** 모든 외부 소스는 **adapters** (`supabase/functions/_shared/adapters/*`)를 경유한다.

### 한국 데이터 소스 — MVP vs 이후

| Source | MVP feasibility | 용도 | 비고 |
|--------|-----------------|------|------|
| **식품안전나라 / 식약처 건강기능식품 품목 정보** (공공데이터포털·오픈API) | **P0 — Phase 0 필수** | 제품명, 제조사, 신고번호, 기능성 표시, 섭취량·섭취방법 텍스트 후보 | 약관·필드 안정성은 Phase 0에서 확정. Adapter: `mfds_catalog` |
| **식약처 회수·판매중지·부적합 공표** | **P0** | Trust Watch 이슈 본문 | join 키가 신고번호/제품명인 경우가 많음 → 링크 정책 보수적 |
| **바코드 매핑 (유통/별도 맵)** | **P1** | 바코드 → 제품 보강 | 커버리지 불완전해도 검색·수동 확인으로 보완 |
| **기능성 원료 기준·고시** | **P1** | ingredients 정규화 | 제품 카드 보조 |
| 이커머스/리뷰 크롤 | **Out** | — | ToS·법적 |
| 해외 catalog (DSLD 등) | **P3** | — | Korea-first 이후 |
| LLM label enrichment | **Optional flag** | pending 초안 | service-role promote only |

MVP에서 “인터넷 화면 공유 / 사려는 제품 화면”은 **앱 내 검색·바코드·(stretch) OCR**으로 충족한다. 시스템 공유 시트 딥링크는 post-MVP.

---

## Key Decisions

| # | Decision | Choice | Rationale |
|---|----------|--------|-----------|
| KD1 | Client | **Expo SDK 53** (managed + EAS) | 바코드·알림 API 고정. 바코드는 **`expo-camera` `CameraView`**. Bare는 hard-block 시에만. |
| KD2 | Navigation / structure | **Expo Router + FSD-lite** | 파일 라우트 + 레이어로 RN 성장 관리. |
| KD3 | Backend | **Supabase project `fxmxhcyfkokagplitdgi`** | Existing project; Auth, Postgres, RLS, Storage, Edge, Vault. Region: confirm in dashboard (PIPA if non-KR). |
| KD4 | Catalog intelligence | **DB-first; LLM assist only** | 지연·비용·출처 귀속. |
| KD5 | Job scheduler | **`pg_cron` + `pg_net` → Edge** + Vault | 네이티브 패턴; bulk seed는 GHA/스크립트. |
| KD6 | Search | **`pg_trgm` primary + FTS on `search_tsv` (`simple`)** | 한국어 형태소 약함; trgm이 fuzzy 품질 담당. |
| KD7 | Matching confirmation | **스택 추가 전 사용자 확인 필수** | Trust 정확도·오등록 방지. |
| KD8 | Alarms vs Trust | **복용=로컬; 이슈=Expo Push** | 오프라인 습관 vs 서버 감지 이슈. |
| KD9 | Primary keys | **Internal UUID + `product_source_links`** | 업스트림 ID 불안정 생존. |
| KD10 | Catalog size | **약관 허용 시 full dump + quality flags** | `is_searchable`, `data_completeness`. |
| KD11 | Photos | **선택 Storage; 매칭 후 삭제 기본** | 프라이버시; 온디바이스 스캔 우선. |
| KD12 | Monetization | **MVP 제외** | 스키마는 이후 Pro에 막지 않음. |
| KD13 | Legal posture | **건강정보 + 습관 가드; 고정 면책** | 의료기기·치료 아님. |
| KD14 | Language | **UI 한국어; 코드 영어** | `shared/i18n/ko.ts` 하드맵. |
| KD15 | Monorepo | **pnpm workspaces** (Turborepo day-1 없음) | `apps/mobile`, `supabase/`, `scripts/`. |
| KD16 | Client data | **TanStack Query v5** | stack/today; 체크인 offline mutation queue. |
| KD17 | Validation | **zod at boundaries from PR1** | RPC/Edge JSON 파싱. |
| KD18 | Testing | **Adapter unit + SQL RLS in CI from PR2** | Maestro later; Detox 불필요. |
| KD19 | LLM match-assist | **기본 off** (`ff_llm_match_assist=false`) | 바코드/검색 경로 차단 금지. |
| KD20 | Catalog exposure | **RPC-only** — 클라이언트에 `products` SELECT 없음 | 스크래핑·raw 유출 완화. |
| KD21 | Check-in | **Model A: 아이템×로컬일 1회 taken** | 다중 `schedule_times` 알람은 가능. |
| KD22 | Raw retention | **90일 기본** 후 null | 감사 창 vs 재배포 위험. |
| KD23 | Issue auto-push | **`exact_report_no`≥0.95 또는 `exact_barcode`≥0.99 또는 `manual` (confidence 고정 1.0, 추가 threshold 없음)** | 이름/LLM 링크는 자동 푸시 금지. |
| KD24 | Auth MVP | **Email OTP (6-digit) in-app primary**; magic link secondary | RN deep-link 핸드오프 실패 회피. Social post-MVP. |
| KD25 | Trust UX tiers | **Confirmed** (push-eligible) + **Possible** (in-app only, muted) | 이름+제조사 공표 빈도로 false-negative 완화. |
| KD26 | Alarm clock source | **Device local wall clock** for dose fire times; **`profiles.timezone` only for `taken_on`** | 여행 중 알람은 기기 시계; 체크인 날짜는 프로필 TZ. |
| KD27 | SECURITY DEFINER owner | Role **`definer_role`** (SELECT catalog; limited user reads for stack RPC) | Over-privileged `postgres` footgun 회피. |
| KD28 | Feature flags store | **`public.app_config`** (service write; authenticated read via RPC `get_app_config`) | Server flags 일관; client caches with TTL. |
| KD29 | Anon catalog search | **`ff_anon_search = false` (hard OFF MVP)** | Search/detail only after login (OQ2). |
| KD30 | Dose interval model | **Structured min-interval on stack (+ catalog guidance)**; text fallback | OQ10; PR7 alarm suppression uses structured hours. |
| KD31 | Trust store copy | **Narrow:** “공표 모니터링 + 가능 매칭 안내” | Confirmed push conservative; Possible in-app only (OQ11). Never “모든 회수 즉시 알림”. |

---

## Proposed Design

### High-level architecture

```mermaid
flowchart TB
  subgraph Client["Expo RN App SDK 53"]
    UI[Screens / FSD layers]
    LocalNotif[expo-notifications local]
    Camera[CameraView barcode / OCR]
    SBClient[Supabase JS + TanStack Query]
  end

  subgraph Supabase["Supabase Project"]
    Auth[GoTrue Auth]
    PG[(Postgres + RLS on ALL public tables)]
    Storage[Storage: match-photos]
    EF[Edge Functions + secret verify]
    Cron[pg_cron + pg_net]
    Vault[Vault secrets]
  end

  subgraph External["External"]
    MFDS[식품안전나라 / 식약처 APIs]
    ExpoPush[Expo Push API]
    LLM[LLM optional]
  end

  UI --> SBClient
  Camera --> UI
  SBClient --> Auth
  SBClient -->|RPC only for catalog| PG
  SBClient --> Storage
  SBClient --> EF
  LocalNotif --> UI

  Cron -->|Bearer secret + apikey| EF
  EF --> PG
  EF --> MFDS
  EF --> ExpoPush
  EF --> LLM
  EF --> Vault
```

### Monorepo layout (greenfield)

```text
vita-guard/
  apps/
    mobile/                 # Expo RN SDK 53
      app/                  # Expo Router (thin)
      src/
        pages/
        widgets/
        features/
        entities/
        shared/
          api/
          i18n/ko.ts
          lib/
          ui/
          config/
  packages/
    shared-types/           # zod when scripts + mobile share
  supabase/
    config.toml
    migrations/
    tests/                  # RLS SQL tests
    seed/
    functions/
      _shared/
        adapters/
        auth.ts
        barcodes.ts
      catalog-sync/
      issues-sync/
      match-assist/
      issue-push/
      account-delete/
      enrichment-pass/      # optional / post-MVP
      raw-payload-cleanup/
  scripts/
    seed-catalog.ts
    perf-match-baseline.ts
    phase0-field-audit.ts
    fixtures/
  docs/
    phase0-mfds-audit.md
    perf-baseline.md
    legal/
  .github/workflows/ci.yml
  pnpm-workspace.yaml
  package.json
  README.md
```

### Client architecture (FSD-lite)

| Layer | Responsibility | Examples |
|-------|----------------|----------|
| `app/` (Expo Router) | route files only | `app/(tabs)/index.tsx` |
| `pages/` | screen composition | `pages/home`, `pages/product-detail` |
| `widgets/` | multi-feature UI | `widgets/today-stack`, `widgets/trust-banner` |
| `features/` | interactions | `search-product`, `check-in`, `scan-barcode`, `watch-toggle` |
| `entities/` | domain + mappers + zod | `product`, `stack-item`, `issue` |
| `shared/` | supabase, query, ui, i18n | `shared/api/supabase.ts` |

Import rule: only downward (pages → widgets → features → entities → shared).

**Deep links (`vitaguard` scheme):**

| Path | Screen |
|------|--------|
| `vitaguard://products/:productId` | Product detail |
| `vitaguard://products/:productId/issues/:issueId` | Detail + Trust/issue sheet |
| `vitaguard://stack` | Stack tab |
| `vitaguard://pending/:pendingId` | Pending status (**auth required**) |

Push `data`: `{ "url": "vitaguard://products/.../issues/..." }`.

**Auth-gated deep link (normative):** On cold start, if route requires session and user is logged out: store `returnTo` (full path + query) in secure memory / AsyncStorage → complete OTP login → Expo Router `router.replace(returnTo)`. Apply to `pending/*`, stack mutations deep links, and Trust issue deep links. Never leave user on blank Home without completing navigation after auth.

### 제품 사용자 플로우 (요약)

#### Feature 1 — My Stack

| Step | 사용자 | 시스템 |
|------|--------|--------|
| 1 | 바코드 스캔 / 이름 검색 / (stretch) 라벨 사진 | `match_products` 후보 + score + method |
| 2 | **Confirm sheet**에서 제품 확정 또는 “목록에 없음” | 필수 표시: name, brand/manufacturer, barcode(있으면), report_no(있으면). 확인 시에만 insert; 없음 → pending |
| 2b | 바코드 miss | “검색으로 찾기” CTA (server는 fall-through 안 함; client re-path) |
| 3 | 시작일·복용 시각·요일·알람 설정 | `started_at`, `schedule_times[]`, `schedule_days[]`, 로컬 알림 |
| 4 | 제품 카드 | dose / claims / ingredients / timing 텍스트 / 복용 기간 |
| 5 | 알람 → 오늘 체크인 | Model A; off-schedule day에도 체크인 가능 |
| 6 | 잘못 등록 시 | **제품 교체**(deactivate old + add new) 또는 soft-deactivate |

#### Feature 2 — Trust Watch

| Step | 사용자 | 시스템 |
|------|--------|--------|
| 1 | 제품 상세 / 스택 배지 | **Confirmed** (강) + **Possible** (약, 미확인 카피) 이슈 표시 |
| 2 | (백그라운드) | `issues-sync` → link → Confirmed만 outbox enqueue |
| 3 | 스택 watch on | Confirmed 매칭 시 Expo Push + deep link |
| 4 | Watch off / 이슈 해소 | pending outbox suppress |
| 5 | Ops | `scripts/manual-link-issue.ts` 또는 SQL runbook으로 `manual` 링크 |

### Pillar A — My Stack (sequence)

```mermaid
sequenceDiagram
  actor U as User
  participant App as Expo App
  participant SB as Supabase
  participant DB as Postgres

  U->>App: Search / barcode / OCR
  App->>SB: RPC match_products
  SB->>DB: barcode → exact name → FTS/trgm/OCR tokens
  DB-->>App: candidates + scores + match_method
  opt Low confidence spread
    App->>SB: match-assist Edge (LLM rank, flag off by default)
    SB-->>App: re-ranked candidates
  end
  U->>App: Confirm product
  App->>SB: insert user_stack_items
  App->>App: schedule local notifications (all schedule_times)
  U->>App: Check-in today (once per item per local day)
  App->>SB: intake_logs (client_id + daily uniqueness)
```

### Pillar B — Trust Watch (sequence)

```mermaid
sequenceDiagram
  participant Cron as pg_cron
  participant Sync as issues-sync
  participant DB as Postgres
  participant Push as issue-push
  participant Expo as Expo Push API
  participant App as User device

  Cron->>Sync: HTTP + cron secret
  Sync->>Sync: adapter fetch issues
  Sync->>DB: upsert issues
  Sync->>DB: link products (ordered methods + confidence)
  Sync->>DB: enqueue issue_notifications (strict filters)
  Sync->>DB: ingest_runs
  Cron->>Push: every 15m or after sync
  Push->>DB: claim pending outbox rows
  Push->>Expo: batches ≤100
  Expo->>App: remote notification + deep link
  Note over Push,DB: suppress on resolved / watch off / low confidence
```

### Matching pipeline (authoritative)

스택 추가 전 **사용자 확인 필수**. Confirm sheet **필수 필드 표시**: `name`, `brand_name`/`manufacturer_name`, `barcode` (nullable), `report_no` (nullable). exact_name이 여러 row를 반환하면 **반드시 목록으로 분해**(제조사·바코드 비교); 단일 자동 선택 금지.

```text
1. barcode exact on normalize_barcode(input)
2. exact name on name_normalized = lower(trim(query_text))  -- may return multi-manufacturer
3. fuzzy: pg_trgm on name_normalized / lower(brand) + FTS on search_tsv
4. if ocr_tokens: word_similarity against name_normalized
5. optional LLM re-rank if top1 - top2 < ε (default ε = 0.08) and ff_llm_match_assist
6. user confirms one candidate OR "not listed"
7. not listed → pending_products (+ optional photo)
```

**Exclusive control-flow:** `query_barcode` non-null → barcode branch only then `RETURN` (miss여도 fuzzy 금지). Client on barcode miss: show empty + **“검색으로 찾기”** (new call with `query_text` only). exact_name hit → exclusive; miss → fuzzy.

**Post-add residual risk:** wrong confirm → wrong Trust for life of stack item. Mitigation: confirm sheet disambiguation; stack **교체 제품** action; optional “바코드로 재확인” entry on stack detail.

**Performance targets**

| Path | p95 |
|------|-----|
| Exact barcode or exact name | &lt; 500ms |
| Fuzzy / OCR top-k | &lt; 1.5s |
| 정상 경로 체감 (사용자 사고 시간 제외) | &lt; 1–2s |

**Perf gate (M2):** `scripts/seed-catalog.ts --perf`로 N≥10_000 시드 → `scripts/perf-match-baseline.ts` → `docs/perf-baseline.md`. 미달 시 waiver + root cause.

**Minimum indexes:** partial unique barcode; btree `name_normalized`; GIN `search_tsv`; GIN trgm name/brand; `report_no`; ingredients/issues/links; active stack; watch product; intake day uniques; pending outbox.

### Ingest architecture

```mermaid
flowchart LR
  subgraph Sources
    S1[P0 Catalog MFDS]
    S2[P0 Issues MFDS]
    S3[P1 Barcode map]
    S4[P1 Ingredient standards]
  end

  subgraph Adapters
    A1[CatalogAdapter]
    A2[IssuesAdapter]
    A3[BarcodeAdapter]
  end

  subgraph Core
    N[Normalize + barcode + hash]
    M[Merge policy]
    U[Upsert products / issues]
    R[ingest_runs]
    L[product_source_links]
  end

  S1 --> A1 --> N --> M --> U --> R
  S2 --> A2 --> N --> U
  S3 --> A3 --> N --> M
  U --> L
```

**Adapter interface (TypeScript):**

```ts
// supabase/functions/_shared/adapters/types.ts
export type SourceSystem = 'mfds_catalog' | 'mfds_issues' | 'barcode_map' | 'manual';

export interface RawRecord {
  source: SourceSystem;
  sourceRecordId: string;
  payload: Record<string, unknown>;
  fetchedAt: string;
}

export interface NormalizedClaim {
  claimText: string;
  claimCode?: string;
  sourceSystem: SourceSystem;
}

export interface NormalizedIngredient {
  name: string;              // will be name_normalized for de-dupe
  amountValue?: number;
  amountUnit?: string;
  amountText?: string;
  isPrimary?: boolean;
}

export interface NormalizedProduct {
  externalKey: string;
  name: string;
  brandName?: string;
  manufacturerName?: string;
  barcode?: string;          // normalize_barcode() already applied
  reportNo?: string;
  dailyDoseText?: string;
  howToTakeText?: string;
  timingText?: string;
  minIntervalHours?: number;       // parsed when feasible
  form?: string;
  claims: NormalizedClaim[];       // may be empty
  ingredients: NormalizedIngredient[];
  raw: Record<string, unknown>;
  contentHash: string;             // see content_hash algorithm below
}

export interface CatalogAdapter {
  source: SourceSystem;
  fetchPage(cursor: string | null): Promise<{ records: RawRecord[]; nextCursor: string | null }>;
  normalize(raw: RawRecord): NormalizedProduct | null;
}
```

**Phase 0 field map (claims/ingredients):**

| MFDS-ish source field (examples) | Target |
|----------------------------------|--------|
| 기능성 내용 / 기능성 | `product_claims.claim_text` (+ optional code) |
| 기능성 원료 / 주원료 | `ingredients` + `product_ingredients` |
| 1일 섭취량 | `daily_dose_text` |
| 섭취방법 / 섭취 시 주의사항 | `how_to_take_text` / `timing_text` |
| 복용 간격 (파싱 가능 시) | `min_interval_hours` (+ raw in `timing_text`) |
| Free-text only blob | Prefer split; if impossible, one `product_claims` row with full text + leave ingredients empty; set low `data_completeness` |

**Barcode normalize (SQL + TS shared semantics):**

```sql
create or replace function public.normalize_barcode(input text)
returns text
language sql
immutable
as $$
  select nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '');
$$;
```

#### `content_hash` algorithm (normative)

Shared helper `hashNormalizedProduct(p: NormalizedProduct): string` (TS) used by adapters + unit tests:

1. Build object of **ingest-owned fields only**:  
   `name, brandName, manufacturerName, barcode, reportNo, dailyDoseText, howToTakeText, timingText, minIntervalHours, form,`  
   `claims: sorted by claimText then claimCode`,  
   `ingredients: sorted by lower(name) then amountText`.
2. Canonicalize: trim all strings; empty string → omit or `null` consistently; numbers as fixed decimal string without trailing zeros; **sorted object keys** (recursive); arrays already sorted.
3. `JSON.stringify` of canonical object (UTF-8).
4. **SHA-256** hex digest → store in `products.content_hash`.
5. Do **not** include `raw`, timestamps, or `externalKey` in hash (source link tracks identity).

Non-deterministic JSON key order or float noise is a **bug** — CI fixture asserts stable hash across two normalize() calls.

#### Product merge policy (normative)

1. Lookup: `product_source_links (source_system, external_key)` → else **`barcode`** → else `report_no` → else create.  
   Barcode is preferred over `report_no` so pack variants sharing one 신고번호 (1 report_no → N products) stay distinct; `report_no` alone only merges when barcodes do not conflict.
2. Always upsert source link (even when product body is noop).
3. When `content_hash` changes: overwrite **scalar** ingest-owned fields on `products` (including `is_active` / `is_searchable` / `data_completeness`) using source priority `mfds_catalog > barcode_map > manual` (lower priority must not overwrite higher-priority non-null scalars unless higher source is absent). Identical `content_hash` → product/claims **noop** (authoritative sources skip wipe rewrite noise; claims already match hash identity).
4. **Claims authority (normative — not every ingest may wipe):**
   - **Claims-authoritative sources (allowlist):** `mfds_catalog` only for MVP (extend allowlist only by design change).
   - When ingest source ∈ allowlist: **wipe-and-replace** `product_claims` for that product with normalized claims (including empty → clear MFDS claims if source says empty).
   - When ingest source ∉ allowlist (e.g. `barcode_map`, `manual` partial): **never DELETE** existing claims. May **INSERT** only if product currently has **zero** claims (fill-empty). Do not replace non-empty claims from lower-priority sources.
5. **Ingredients:** same authority as claims for delete. Upsert amounts by `name_normalized` for any source; **remove missing ingredient rows only if** source is `mfds_catalog`. Lower-priority sources may add missing ingredients but not delete MFDS-sourced rows.
6. 스택 FK `ON DELETE RESTRICT`. 단종 → soft `is_active=false` only if policy allows.
7. 동일 바코드·다른 external key → 한 product, 두 links. Conflicts → `ingest_runs.stats.conflicts`.
8. **report_no uniqueness:** Phase 0 decides. Default until Phase 0: **non-unique** + multi-link.
9. Fixtures: barcode collide; report_no attach; claims+ingredients seed; **mfds claims present → barcode_map sync → claims retained** (Issue 30 gate).

**Raw payload:** `product_source_links` / `issues`에 저장; 클라이언트 RPC에 **미노출**; 90일 후 cleanup job이 null.

### Issue linking & notification state machine

#### Tiered Trust UX (KD25) — normative

| Tier | `trust_tier` | Link criteria | In-app UI | Auto-push? |
|------|--------------|---------------|-----------|------------|
| **Confirmed** | `confirmed` | `exact_report_no` (≥0.95) / `exact_barcode` (≥0.99) / `manual` (always 1.0) | Strong badge; default Trust section | **Yes** if watch on |
| **Possible** | `possible` | `name_brand` sim ≥ 0.80 **and** manufacturer match | Muted badge; copy: **“미확인 가능 매칭 — 공식 공표를 확인하세요”** + `source_url` | **Never** |
| Hidden / ops | — | `name_brand` &lt; 0.80, `llm`, ambiguous | Not user-facing; ops queue | No |

RPC arrays: `active_issues_confirmed` + `active_issues_possible` (or single array with `trust_tier`). Silent empty Confirmed with no Possible UI is **forbidden** for MVP Trust.

**Store / marketing copy (KD31 / OQ11 — FINAL):**

| Allowed | Forbidden |
|---------|-----------|
| “식약처 등 **공표 모니터링** + **가능 매칭 안내**” | “모든 회수·판매중지 **즉시** 알림” |
| Confirmed 이슈에 한해 **보수적** 푸시 (watch on) | Possible 매칭 원격 푸시 |
| 앱 내 Possible: “미확인 가능 매칭 — 공식 공표 확인” | 임상 지시·복용 중지 명령 톤 |

Coverage %와 무관하게 출시 카피는 **좁은 카피**를 기본으로 한다 (Confirmed 푸시는 계속 KD23 게이트).

#### Link order (per new/updated issue)

| Step | `link_method` | Confidence | Auto-link? | Push? | UI tier |
|------|---------------|------------|------------|-------|---------|
| 1 | `exact_report_no` | 0.95 | Yes | Yes if ≥0.95 | confirmed |
| 2 | `exact_barcode` | 0.99 | Yes | Yes if ≥0.99 | confirmed |
| 3 | `name_brand` | 0.50–0.85 | Yes if ≥0.80 + manufacturer | **No** | possible if ≥0.80+mfr else ops only |
| 4 | `llm` | model | flag only; needs_review | **No** | hidden |
| 5 | `manual` | **1.0 fixed** | ops script/SQL | **Yes** (no extra threshold) | confirmed |

#### Ops path for `manual` links (MVP-minimum)

- **Script:** `scripts/manual-link-issue.ts --issue-id <uuid> --product-id <uuid> [--enqueue-push]` using service role.
- **Runbook:** `docs/ops/manual-issue-link.md` — dual-control checklist (two people for production push-eligible links), required fields, audit note in `ingest_runs` or script log.
- **SQL snippet** for emergency (service role SQL editor) checked into runbook.
- Full admin UI = post-MVP. Manual must **not** be a dead enum.

#### Enqueue conditions (push outbox — Confirmed only)

All must hold:

1. `issues.status = 'active'`
2. Link is push-eligible (Confirmed methods above)
3. Stack: `is_active` and `watch_enabled`
4. Outbox uniqueness handled via **upsert** (below), not blind INSERT
5. Device optional: keep `pending` up to 7 days then `suppressed` (`no_device`)

#### Outbox upsert & reopen (normative)

Unique `(user_id, issue_id, product_id)`. **Never** rely on INSERT-only for re-notify.

```sql
-- Pseudo: enqueue or re-open (always reset next_attempt_at)
insert into public.issue_notifications (
  user_id, issue_id, product_id, stack_item_id,
  status, attempt_count, next_attempt_at
)
values ($user, $issue, $product, $stack, 'pending', 0, now())
on conflict (user_id, issue_id, product_id) do update
set
  status = 'pending',
  attempt_count = 0,
  next_attempt_at = now(),
  suppress_reason = null,
  error_message = null,
  expo_ticket_id = null,
  sent_at = null,
  stack_item_id = excluded.stack_item_id
where
  issue_notifications.status in ('sent', 'suppressed', 'failed')
  and (
    $issue_status_transition = 'resolved_to_active'
    or $issue_content_hash_changed
  );
-- Already pending/sending/sent without reopen predicates: no-op (no spam)
```

#### Claim / send lease / retry (normative — `issue-push`)

**Status set:** `pending` | `sending` | `sent` | `failed` | `suppressed`.

**Backoff:** `next_attempt_at = now() + (interval '2 minutes' * (2 ^ least(attempt_count, 6)))` (cap ~2h). Max attempts: **5** then `suppressed` (`max_attempts`).

**Claim (atomic lease — prevents double-send):**

```sql
-- Claim up to 100 rows ready for send; concurrent workers use SKIP LOCKED
update public.issue_notifications n
set
  status = 'sending',
  next_attempt_at = now() + interval '5 minutes'  -- lease: crash recovery reclaims after 5m
where n.id in (
  select id from public.issue_notifications
  where status in ('pending', 'failed')
    and next_attempt_at <= now()
    and attempt_count < 5
    and created_at > now() - interval '7 days'
  order by next_attempt_at, created_at
  for update skip locked
  limit 100
)
returning *;
```

**Stale lease recovery:** rows still `sending` with `next_attempt_at <= now()` are reclaimable — either include `status = 'sending' AND next_attempt_at <= now()` in the claim WHERE, or a one-liner before claim:

```sql
update public.issue_notifications
set status = 'failed'
where status = 'sending' and next_attempt_at <= now();
```

**After Expo API (per row):**

| Outcome | Write |
|---------|--------|
| Ticket OK | `status='sent'`, `sent_at=now()`, `expo_ticket_id=…` |
| DeviceNotRegistered | `status='suppressed'`, `suppress_reason='device_not_registered'`; deactivate `user_devices` |
| Transient error | `status='failed'`, `attempt_count = attempt_count + 1`, `error_message=…`, `next_attempt_at = now() + backoff(attempt_count)`; if `attempt_count >= 5` → `suppressed` (`max_attempts`) |

Workers **must not** send without first holding `status='sending'`. Never leave `pending` while HTTP is in flight.

#### Outbox state machine

```text
pending  → sending  (claim)
failed   → sending  (claim when next_attempt_at <= now() and attempt_count < 5)
sending  → sent | failed | suppressed
sending  → failed   (stale lease expiry)
failed   → suppressed  (max attempts)
sent|suppressed|failed → pending  (reopen upsert only; resets next_attempt_at)
```

| Event | Transition |
|-------|------------|
| Enqueue / reopen upsert | → `pending`, attempt_count=0, **next_attempt_at=now()** |
| Claim | `pending`/`failed` → `sending` + lease `next_attempt_at` |
| Expo ticket ok | → `sent` + ticket + `sent_at` |
| DeviceNotRegistered | → `suppressed`, deactivate device |
| Transient | → `failed`, attempt++, **next_attempt_at = backoff** |
| Stale lease | `sending` → `failed` (or re-claimable when lease expired) |
| watch off | pending/failed/sending → `suppressed` (`watch_off`) |
| Issue resolved | pending/failed/sending → `suppressed` (`issue_resolved`) |
| Max attempts | → `suppressed` (`max_attempts`) |
| Account delete | purge/suppress user outbox + devices |
| Duplicate sync same active issue | **no** second notification |

**Fixtures (PR8/PR9 hard gate):** report_no → Confirmed link + enqueue; ambiguous name-only → no Confirmed push; watch off → no pending; resolved→active re-notifies once; second sync no spam; **transient fail → `failed` with future `next_attempt_at` → later claim succeeds as `sent` without double ticket for concurrent workers**.

### Check-in Model A (normative)

- `schedule_times time[]` → local notification fire times (multiple/day OK).
- **`schedule_days int[]` normative:** `0=Sunday … 6=Saturday` (JS `Date.getDay()`). Local scheduler expands **times × days** for the next N days (or weekly repeating triggers if OS allows).
- Check-in UI: **always available every calendar day** for active stack items (even if today ∉ `schedule_days`); off-schedule day simply has no alarms. Do **not** hide check-in off-schedule.
- `intake_logs`: **at most one row per `(stack_item_id, taken_on)` for any status** — full unique `(stack_item_id, taken_on)`; `status` ∈ (`taken`,`skipped`).
- **Taken undo:** DELETE row (preferred) or client upsert flip; server unique violation → LWW; offline queue fixed `client_id`.
- Today UI: taken / skipped / none (not “2 of 3 doses”).
- **Timezone (KD26):** alarms = **device wall clock**; `taken_on` = date in `profiles.timezone` (default `Asia/Seoul`).
- **Model B (post-MVP):** `dose_index` + unique per slot.

### Structured dose interval (KD30 / OQ10 — FINAL, MVP)

Not text-only. Catalog + stack carry **structured** interval guidance; free-form text remains fallback for display.

| Field | Table | Type | Meaning |
|-------|-------|------|---------|
| `min_interval_hours` | `products` | `numeric` nullable | Catalog guidance: minimum hours between doses (from label/ingest when parseable) |
| `timing_text` | `products` | `text` | Free-form fallback (“식후”, “8시간 간격” raw) |
| `min_interval_hours` | `user_stack_items` | `numeric` nullable | **User override**; if null, inherit product catalog value |
| `interval_guidance_text` | `user_stack_items` | `text` nullable | Optional user-facing note; defaults from product `timing_text` |

**Semantics (habit support, not medical dosing):**

1. On stack add: copy product `min_interval_hours` / `timing_text` into stack defaults; user may edit.
2. **Alarm generation (PR7):** still driven by `schedule_times` × `schedule_days`. If two consecutive scheduled fire times are closer than `min_interval_hours` (when non-null), **suppress or shift** the later alarm with UI warning (“최소 간격 N시간 미만 — 알람을 조정할까요?”). Default MVP: **warn + allow user to keep**, or suppress later fire until interval elapsed after last **taken** check-in when `suppress_alarms_within_interval=true` (stack flag default **false** for less surprise; product may enable).
3. **Post-check-in soft guard:** after `status=taken`, optionally cancel remaining local alarms for that stack item until `taken_at + min_interval_hours` (only if user enabled “간격 가드” in stack settings — default **off** to avoid surprising silent alarms).
4. Never invent clinical max-dose; null interval = no structured suppression.
5. Ingest: parse hours when obvious; else leave null + keep `timing_text`.

**Complexity impact:** PR2b schema fields; PR6 stack edit UI; **PR7** interval-aware scheduling + optional post-taken suppress; tests for adjacent schedule_times clash.

### Local notification reliability contract (normative — G4 / PR7)

Dose reminders are a pillar; implement as a **contract**, not ad-hoc `scheduleNotificationAsync`.

#### Permissions

| Platform | Behavior |
|----------|----------|
| iOS | Request **alert** permission (not silent-only). Provisional optional later. Denial: Settings deep-link + banner “알람이 꺼져 있어요”. |
| Android 13+ | `POST_NOTIFICATIONS` runtime. Denial UX same. |
| Android channels | `dose-reminders` DEFAULT importance; `trust-alerts` HIGH (remote). |

#### Exact alarms (Android 12+)

- Prefer exact alarm when permitted (`SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM` per Play policy for time-sensitive habit reminders).
- If exact denied: fall back to inexact + copy “OS 절전으로 알람이 수 분 지연될 수 있어요.”
- Document Play eligibility in `docs/legal/play-alarms.md` before store submit.

#### Reschedule triggers (must re-register full set)

1. Stack item create / update (`schedule_times`, `schedule_days`, `min_interval_hours`, interval guard flags, `is_active`)
2. Stack item soft-delete / deactivate → cancel all IDs for that item
3. App cold start / foreground (reconcile scheduled vs desired; re-apply interval suppress after last taken)
4. Notification permission granted
5. Device timezone change broadcast / AppState after travel
6. Login session restore
7. Check-in `taken` when interval guard on → reschedule/cancel fires inside `min_interval_hours`

#### Notification ID scheme

```text
id = `dose:${stack_item_id}:${weekday0to6}:${HHMM}`
```

Cancel by prefix `dose:${stack_item_id}:` on edit. Cap: if scheduled count approaches iOS pending limit (~64), schedule rolling **next 7 days** only and refresh on foreground.

#### Reliability & product copy

- Reboot: OS restores local notifications scheduled with Expo; still **reconcile on first launch after boot**.
- Force-stop / aggressive OEM battery: known limitation → Settings FAQ.
- Product copy (Settings + first alarm enable): **“운영체제 설정·절전 모드에 따라 알람이 지연되거나 누락될 수 있습니다.”**
- QA checklist (real devices, **EAS build not Expo Go alone**): permission deny/grant; edit times; deactivate item; reboot; Doze; dual stack items × 3 times.

#### iOS Focus / interruption

- Dose local: default interruption; do **not** request Critical Alert entitlement MVP.
- Trust remote: high priority; see Push strategy for Expo payload.

### Schedulers

| Job | Schedule (approx) | Function | Timeout |
|-----|-------------------|----------|---------|
| `daily_catalog_sync` | 03:30 daily KST | `catalog-sync` **incremental only** | 150s |
| `issues_sync` | every 6h | `issues-sync` | 150s |
| `issue_push_dispatch` | every 15m | `issue-push` | 60s |
| `raw_payload_cleanup` | weekly | `raw-payload-cleanup` | 60s |
| `enrichment_pass` | weekly optional | `enrichment-pass` | 150s |
| Bulk seed / full dump | on-demand | GHA / local service role | n/a |

Jobs ship **commented/disabled** until Vault secrets exist.

#### Incremental `catalog-sync` (normative)

Edge **must not** attempt full dump within 150s.

| Rule | Value |
|------|-------|
| Cursor | Stored in latest successful/partial `ingest_runs.meta.cursor` for `job_name=catalog-sync` |
| Page size | Adapter-defined (e.g. 100–500 records); env `CATALOG_PAGE_SIZE` |
| Max pages / invocation | e.g. 20 or until 120s wall clock |
| Status | `partial` if `nextCursor != null`; `succeeded` if exhausted |
| Continuation | Next cron picks up cursor; no parallel overlapping runs (lock via `ingest_runs status=running` or advisory lock) |
| Full dump | **Scripts/GHA only** (`scripts/seed-catalog.ts`), never Edge daily job |

**Vault secrets:** `project_url`, `service_role_key`, `cron_function_secret` (= Edge `CRON_SECRET`).

```sql
-- Example: issues-sync every 6 hours (only after vault secrets exist)
select cron.schedule(
  'issues-sync-every-6h',
  '0 */6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/issues-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_function_secret')
    ),
    body := jsonb_build_object('mode', 'incremental', 'invoked_at', now()),
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);
```

**Edge auth (required):**

```ts
// supabase/functions/_shared/auth.ts
export function isCronAuthorized(req: Request): boolean {
  const secret = Deno.env.get('CRON_SECRET');
  const header = req.headers.get('x-cron-secret');
  return Boolean(secret && header === secret);
}
```

Cron handlers must **return 401** (not throw opaque errors). User-facing functions verify user JWT.

### Push strategy

| Concern | Approach |
|---------|----------|
| Dose reminders | **Local** per reliability contract (KD26) |
| Trust Watch | **Remote** Expo Push via `issue-push` (Confirmed only) |
| Token storage | `user_devices`; refresh on foreground / permission |
| Multi-device | All active tokens |
| Batching | ≤100 / Expo request |
| Expo Go | Remote push 불안정 → **EAS dev builds** for PR9+ |
| Android channels | `trust-alerts` HIGH; `dose-reminders` DEFAULT |
| iOS Trust | Default high priority; **no** Critical Alerts MVP; interruption level `active` (or `timeSensitive` only if entitlement justified later) |
| Deep link | `data.url` |
| Watch off / logout | suppress / deactivate |

**Expo Push message shape (Trust):**

```json
{
  "to": "ExponentPushToken[…]",
  "title": "제품 관련 공표 안내",
  "body": "스택의 {productName}에 확인된 이슈가 있습니다. 공식 안내를 확인하세요.",
  "priority": "high",
  "channelId": "trust-alerts",
  "sound": "default",
  "data": { "url": "vitaguard://products/{id}/issues/{issueId}" }
}
```

Do **not** set `_contentAvailable` / silent background wake for Trust MVP (avoid background abuse). Receipt polling = P1 optional job for token hygiene.

### Canonical RPCs (SECURITY DEFINER)

Clients **never** `SELECT` catalog tables. All catalog RPCs:

- `SECURITY DEFINER`
- `set search_path = public`
- **Owner: `definer_role`** (not superuser for routine; grants: `SELECT` on catalog tables + `SELECT` on `user_stack_items`/`intake_logs`/`profiles` as needed for stack RPC; **no** client-writable grants beyond what's required)
- Never return `raw_payload`
- Trust: **both** confirmed and possible tiers (labeled)

| RPC | Purpose |
|-----|---------|
| `match_products(...)` | Search / barcode / OCR |
| `get_product_detail(product_id)` | Card + claims + ingredients + Trust tiers |
| `get_my_stack_today(p_taken_on date default null)` | Home/Stack hydrate |
| `get_app_config()` | Feature flags map for clients |

**CI (PR2c):** `authenticated` has no `SELECT` on `public.products`; smoke RPCs still return data; definer owner assert.

**RPC scrape residual risk (KD20 honesty):** RPC-only blocks table dumps but **does not eliminate** systematic extraction. Mitigations MVP:

| Control | Spec |
|---------|------|
| Auth required | Default no anon execute |
| Fuzzy min length | `char_length(q_norm) >= 2` else empty |
| **Rate limit (MVP mechanism)** | **In-RPC bucket table** (see below) — works with direct Supabase JS → PostgREST RPC. Not Edge-proxy dependent. |
| Quotas | **60 `match_products` / user / rolling hour**, **120 `get_product_detail` / user / rolling hour** (tune via `app_config`) |
| On exceed | `raise exception 'rate_limit_exceeded' using errcode = 'P0001'` → client maps to toast / HTTP-like 429 handling |
| Audit | Increment still logged; alert on sustained ceiling per user |
| Accepted risk | Multi-account slow scrape still possible — **accepted for MVP**; do not market “scrape-proof” |
| Optional later | Cloudflare in front of custom domain — **not** required for MVP DoD |

**In-RPC rate limit (normative):**

```sql
create table public.rpc_rate_buckets (
  user_id uuid not null references auth.users(id) on delete cascade,
  rpc_name text not null,
  window_start timestamptz not null,
  call_count int not null default 0,
  primary key (user_id, rpc_name, window_start)
);
-- RLS: deny all for authenticated/anon (definer only)
alter table public.rpc_rate_buckets enable row level security;

-- Called at start of match_products / get_product_detail (SECURITY DEFINER)
create or replace function public.assert_rpc_rate_limit(
  p_rpc text,
  p_limit int,
  p_window interval default interval '1 hour'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  win timestamptz := date_trunc('hour', now()); -- rolling hour bucket start
  cnt int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.rpc_rate_buckets (user_id, rpc_name, window_start, call_count)
  values (uid, p_rpc, win, 1)
  on conflict (user_id, rpc_name, window_start)
  do update set call_count = public.rpc_rate_buckets.call_count + 1
  returning call_count into cnt;
  if cnt > p_limit then
    raise exception 'rate_limit_exceeded' using errcode = 'P0001';
  end if;
end;
$$;
alter function public.assert_rpc_rate_limit(text, int, interval) owner to definer_role;
-- First line of match_products body: perform public.assert_rpc_rate_limit('match_products', 60);
-- First line of get_product_detail body: perform public.assert_rpc_rate_limit('get_product_detail', 120);
-- get_my_stack_today / get_app_config: no rate limit MVP (low cardinality)
```

```sql
-- Role for definer RPCs (migration)
do $$ begin
  create role definer_role nologin;
exception when duplicate_object then null;
end $$;
grant usage on schema public to definer_role;
grant select on public.products, public.product_claims, public.product_ingredients,
  public.ingredients, public.product_issue_links, public.issues,
  public.user_stack_items, public.intake_logs, public.profiles, public.app_config
  to definer_role;
grant select, insert, update on public.rpc_rate_buckets to definer_role;

create or replace function public.match_products(
  query_text text default null,
  query_barcode text default null,
  ocr_tokens text[] default null,
  match_limit int default 20,
  min_score real default 0.15
)
returns table (
  product_id uuid,
  name text,
  brand_name text,
  manufacturer_name text,
  barcode text,
  report_no text,
  match_method text,
  score real
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q_barcode text := public.normalize_barcode(query_barcode);
  q_norm text := nullif(lower(trim(coalesce(query_text, ''))), '');
  lim int := least(greatest(coalesce(match_limit, 20), 1), 50);
begin
  perform public.assert_rpc_rate_limit('match_products', 60);
  -- 1) barcode exact — exclusive; no fall-through on miss
  if q_barcode is not null then
    return query
      select p.id, p.name, p.brand_name, p.manufacturer_name, p.barcode, p.report_no,
             'barcode'::text, 1.0::real
      from public.products p
      where p.barcode = q_barcode
        and p.is_active = true
        and p.is_searchable = true
      limit 1;
    return;
  end if;

  -- 2) exact normalized name — exclusive if any hit (may be multi-manufacturer)
  if q_norm is not null then
    return query
      select p.id, p.name, p.brand_name, p.manufacturer_name, p.barcode, p.report_no,
             'exact_name'::text, 1.0::real
      from public.products p
      where p.name_normalized = q_norm
        and p.is_active = true
        and p.is_searchable = true
      limit lim;
    if found then
      return;
    end if;
  end if;

  -- 3) fuzzy: always compare lowercased / name_normalized (pg_trgm is case-sensitive)
  if q_norm is not null and char_length(q_norm) < 2 then
    return;
  end if;

  return query
  with base as (
    select
      p.id,
      p.name,
      p.brand_name,
      p.manufacturer_name,
      p.barcode,
      p.report_no,
      greatest(
        case when q_norm is not null then similarity(p.name_normalized, q_norm) else 0 end,
        case when q_norm is not null
          then similarity(lower(coalesce(p.brand_name, '')), q_norm) else 0 end,
        case when q_norm is not null
          then similarity(lower(coalesce(p.manufacturer_name, '')), q_norm) else 0 end,
        case
          when q_norm is not null and p.search_tsv @@ plainto_tsquery('simple', q_norm)
          then 0.35 + ts_rank_cd(p.search_tsv, plainto_tsquery('simple', q_norm))
          else 0
        end,
        case
          when ocr_tokens is not null and cardinality(ocr_tokens) > 0 then (
            select coalesce(max(word_similarity(lower(t), p.name_normalized)), 0)
            from unnest(ocr_tokens) as t
            where length(trim(t)) >= 2
          )
          else 0
        end
      )::real as score,
      case
        when ocr_tokens is not null and cardinality(ocr_tokens) > 0 then 'ocr_fuzzy'
        else 'fuzzy'
      end as method
    from public.products p
    where p.is_active = true
      and p.is_searchable = true
      and (
        (q_norm is not null and (
          p.name_normalized % q_norm
          or lower(coalesce(p.brand_name, '')) % q_norm
          or lower(coalesce(p.manufacturer_name, '')) % q_norm
          or p.search_tsv @@ plainto_tsquery('simple', q_norm)
        ))
        or (
          ocr_tokens is not null and exists (
            select 1 from unnest(ocr_tokens) t
            where length(trim(t)) >= 2
              and (
                word_similarity(lower(t), p.name_normalized) > 0.4
                or p.name_normalized like '%' || lower(trim(t)) || '%'
              )
          )
        )
      )
  )
  select b.id, b.name, b.brand_name, b.manufacturer_name, b.barcode, b.report_no,
         b.method, b.score
  from base b
  where b.score >= min_score
  order by b.score desc
  limit lim;
end;
$$;

alter function public.match_products(text, text, text[], int, real) owner to definer_role;
revoke all on function public.match_products(text, text, text[], int, real) from public;
grant execute on function public.match_products(text, text, text[], int, real) to authenticated;

-- Optional session: set pg_trgm.similarity_threshold = 0.3 in function via set_config if needed.

create or replace function public.get_product_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  perform public.assert_rpc_rate_limit('get_product_detail', 120);

  select jsonb_build_object(
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'brand_name', p.brand_name,
      'manufacturer_name', p.manufacturer_name,
      'barcode', p.barcode,
      'report_no', p.report_no,
      'daily_dose_text', p.daily_dose_text,
      'how_to_take_text', p.how_to_take_text,
      'timing_text', p.timing_text,
      'min_interval_hours', p.min_interval_hours,
      'form', p.form,
      'image_url', p.image_url,
      'data_completeness', p.data_completeness
    ),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'claim_text', c.claim_text,
        'claim_code', c.claim_code,
        'source_system', c.source_system
      ) order by c.created_at)
      from public.product_claims c where c.product_id = p.id
    ), '[]'::jsonb),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.name,
        'amount_text', pi.amount_text,
        'amount_value', pi.amount_value,
        'amount_unit', pi.amount_unit,
        'is_primary', pi.is_primary
      ) order by pi.is_primary desc, i.name)
      from public.product_ingredients pi
      join public.ingredients i on i.id = pi.ingredient_id
      where pi.product_id = p.id
    ), '[]'::jsonb),
    'active_issues_confirmed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'trust_tier', 'confirmed'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and (
          (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
          or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
          or (pil.link_method = 'manual')
        )
    ), '[]'::jsonb),
    'active_issues_possible', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', iss.id,
        'issue_type', iss.issue_type,
        'title', iss.title,
        'summary', iss.summary,
        'source_url', iss.source_url,
        'published_at', iss.published_at,
        'link_method', pil.link_method,
        'confidence', pil.confidence,
        'manufacturer_matched', pil.manufacturer_matched,
        'trust_tier', 'possible'
      ) order by iss.published_at desc nulls last)
      from public.product_issue_links pil
      join public.issues iss on iss.id = pil.issue_id
      where pil.product_id = p.id
        and iss.status = 'active'
        and pil.link_method = 'name_brand'
        and pil.confidence >= 0.80
        and pil.manufacturer_matched = true
    ), '[]'::jsonb)
  )
  into result
  from public.products p
  where p.id = p_id and p.is_active = true;

  return result;
end;
$$;

alter function public.get_product_detail(uuid) owner to definer_role;
revoke all on function public.get_product_detail(uuid) from public;
grant execute on function public.get_product_detail(uuid) to authenticated;

create or replace function public.get_my_stack_today(p_taken_on date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  tz text;
  day date;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  select coalesce(pr.timezone, 'Asia/Seoul') into tz
  from public.profiles pr where pr.user_id = uid;
  tz := coalesce(tz, 'Asia/Seoul');
  day := coalesce(p_taken_on, (timezone(tz, now()))::date);

  return coalesce((
    select jsonb_agg(row_json order by (row_json->>'created_at') desc)
    from (
      select jsonb_build_object(
        'stack_item_id', s.id,
        'product_id', s.product_id,
        'started_at', s.started_at,
        'schedule_times', s.schedule_times,
        'schedule_days', s.schedule_days,
        'dose_label', s.dose_label,
        'min_interval_hours', coalesce(s.min_interval_hours, p.min_interval_hours),
        'interval_guidance_text', coalesce(s.interval_guidance_text, p.timing_text),
        'suppress_alarms_within_interval', s.suppress_alarms_within_interval,
        'watch_enabled', s.watch_enabled,
        'notes', s.notes,
        'created_at', s.created_at,
        'product', jsonb_build_object(
          'name', p.name,
          'brand_name', p.brand_name,
          'manufacturer_name', p.manufacturer_name,
          'barcode', p.barcode,
          'report_no', p.report_no,
          'image_url', p.image_url,
          'daily_dose_text', p.daily_dose_text,
          'how_to_take_text', p.how_to_take_text,
          'timing_text', p.timing_text,
          'min_interval_hours', p.min_interval_hours
        ),
        'intake_today', (
          select jsonb_build_object(
            'status', il.status,
            'taken_at', il.taken_at,
            'source', il.source
          )
          from public.intake_logs il
          where il.stack_item_id = s.id
            and il.user_id = uid
            and il.taken_on = day
          order by il.taken_at desc
          limit 1
        ),
        'trust_issues_confirmed', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', iss.id,
            'issue_type', iss.issue_type,
            'title', iss.title,
            'source_url', iss.source_url,
            'link_method', pil.link_method,
            'confidence', pil.confidence,
            'trust_tier', 'confirmed'
          ))
          from public.product_issue_links pil
          join public.issues iss on iss.id = pil.issue_id
          where pil.product_id = s.product_id
            and iss.status = 'active'
            and (
              (pil.link_method = 'exact_report_no' and pil.confidence >= 0.95)
              or (pil.link_method = 'exact_barcode' and pil.confidence >= 0.99)
              or (pil.link_method = 'manual')
            )
        ), '[]'::jsonb),
        'trust_issues_possible', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', iss.id,
            'issue_type', iss.issue_type,
            'title', iss.title,
            'source_url', iss.source_url,
            'link_method', pil.link_method,
            'confidence', pil.confidence,
            'manufacturer_matched', pil.manufacturer_matched,
            'trust_tier', 'possible'
          ))
          from public.product_issue_links pil
          join public.issues iss on iss.id = pil.issue_id
          where pil.product_id = s.product_id
            and iss.status = 'active'
            and pil.link_method = 'name_brand'
            and pil.confidence >= 0.80
            and pil.manufacturer_matched = true
        ), '[]'::jsonb)
      ) as row_json
      from public.user_stack_items s
      join public.products p on p.id = s.product_id
      where s.user_id = uid
        and s.is_active = true
        and p.is_active = true
    ) q
  ), '[]'::jsonb);
end;
$$;

alter function public.get_my_stack_today(date) owner to definer_role;
revoke all on function public.get_my_stack_today(date) from public;
grant execute on function public.get_my_stack_today(date) to authenticated;

-- Feature flags / tunables (table deny-all for clients; this RPC only)
create or replace function public.get_app_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  -- Never expose service secrets; app_config holds only client-safe flags/tunables
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  into result
  from public.app_config;
  return result;
end;
$$;

alter function public.get_app_config() owner to definer_role;
revoke all on function public.get_app_config() from public;
grant execute on function public.get_app_config() to authenticated;
```

**Possible-tier manufacturer (KD25):** Write path (`issues-sync` linker) sets `product_issue_links.manufacturer_matched` when name_brand link also matches manufacturer (normalized string equality or high similarity). **RPC read path filters `manufacturer_matched = true`** so ad-hoc SQL inserts cannot surface Possible without the flag. Linker must not insert user-facing `name_brand` Possible rows with `manufacturer_matched=false` (those stay ops-only / unlinked).

Home must call `get_my_stack_today` — **not** `user_stack_items.select('*, products(*)')`.

Client always shows **candidate list + match_method + score + manufacturer**, never auto-adds. Trust badge: strong if confirmed length &gt; 0; muted if only possible.

### LLM usage (bounded)

| Use | Trigger | Guardrails |
|-----|---------|------------|
| Rank assist | `(top1 - top2) < ε` with **ε = 0.08** (app_config tunable) and `ff_llm_match_assist` | Ranking only; no dose invention |
| Pending enrichment | service/admin | Service-role promote only |
| Issue link assist | flag on | Never auto-push; never user Possible without name_brand rules |

Flags live in `public.app_config` (key/value jsonb); server Edge reads same; client via `get_app_config`.

---

## Data Model Changes

### ER overview (MVP)

```mermaid
erDiagram
  products ||--o{ product_ingredients : has
  ingredients ||--o{ product_ingredients : in
  products ||--o{ product_claims : has
  products ||--o{ product_source_links : sourced
  products ||--o{ product_issue_links : affected
  issues ||--o{ product_issue_links : links
  products ||--o{ user_stack_items : stacked
  users ||--o{ user_stack_items : owns
  user_stack_items ||--o{ intake_logs : logs
  users ||--o{ intake_logs : owns
  users ||--o{ user_devices : devices
  users ||--o{ pending_products : submits
  users ||--o{ profiles : has
  issues ||--o{ issue_notifications : notifies
```

> `ingest_runs` is **audit-only** (no FK to products). Jobs record stats/meta; do not model as ER edge to products.  
> Not MVP: `product_ratings_snapshot`, `interaction_rules`.  
> `users` = `auth.users`; `public.profiles` on signup.

### Core schema (migration-ready excerpt)

```sql
-- extensions
create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  brand_name text,
  manufacturer_name text,
  barcode text,
  report_no text,                 -- 품목제조신고번호 등
  category text,
  daily_dose_text text,           -- 1일 섭취량 표시
  how_to_take_text text,          -- 섭취방법
  timing_text text,               -- 시점·간격 free-form fallback
  min_interval_hours numeric check (min_interval_hours is null or min_interval_hours > 0),
  form text,
  image_url text,
  is_active boolean not null default true,
  is_searchable boolean not null default true,
  data_completeness smallint not null default 0 check (data_completeness between 0 and 100),
  content_hash text,
  search_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(brand_name, '') || ' ' ||
      coalesce(manufacturer_name, '')
    )
  ) stored,
  first_seen_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index products_barcode_uidx on public.products (barcode) where barcode is not null;
create index products_name_normalized_idx on public.products (name_normalized);
-- Trgm on normalized/lower expressions used by match_products fuzzy path
create index products_name_normalized_trgm_idx on public.products using gin (name_normalized gin_trgm_ops);
create index products_brand_lower_trgm_idx on public.products using gin ((lower(brand_name)) gin_trgm_ops);
create index products_search_tsv_idx on public.products using gin (search_tsv);
-- report_no: non-unique by default; Phase 0 may upgrade to UNIQUE WHERE report_no IS NOT NULL
create index products_report_no_idx on public.products (report_no) where report_no is not null;

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  kind text,
  unit_standard text,
  created_at timestamptz not null default now(),
  unique (name_normalized)
);

create table public.product_ingredients (
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  amount_value numeric,
  amount_unit text,
  amount_text text,
  is_primary boolean not null default false,
  primary key (product_id, ingredient_id)
);

create table public.product_claims (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  claim_text text not null,
  claim_code text,
  source_system text,
  created_at timestamptz not null default now()
);

create table public.product_source_links (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  source_system text not null,
  external_key text not null,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  last_seen_at timestamptz not null default now(),
  unique (source_system, external_key)
);

create type public.issue_type as enum (
  'recall', 'sales_ban', 'non_compliance', 'other'
);
create type public.issue_status as enum (
  'active', 'resolved', 'unknown'
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  issue_type public.issue_type not null,
  status public.issue_status not null default 'active',
  title text not null,
  summary text,
  body text,
  source_system text not null,
  external_key text not null,
  source_url text,
  published_at timestamptz,
  discovered_at timestamptz not null default now(),
  resolved_at timestamptz,
  raw_payload jsonb,
  raw_payload_expires_at timestamptz not null default (now() + interval '90 days'),
  content_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_system, external_key)
);

create table public.product_issue_links (
  product_id uuid not null references public.products(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  link_method text not null check (link_method in (
    'exact_report_no', 'exact_barcode', 'name_brand', 'llm', 'manual'
  )),
  confidence real not null default 1.0 check (confidence >= 0 and confidence <= 1),
  -- Required true for Possible UI / name_brand user-facing; exact_* / manual default true
  manufacturer_matched boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (product_id, issue_id)
);
-- Linker: set manufacturer_matched=true only when manufacturer rule passes (or method is exact/manual).

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'ko-KR',
  timezone text not null default 'Asia/Seoul',
  disclaimer_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_stack_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  started_at date,
  schedule_times time[] not null default '{}',
  schedule_days int[] not null default '{0,1,2,3,4,5,6}',
  dose_label text,
  -- KD30 structured interval (user override; null = inherit product.min_interval_hours)
  min_interval_hours numeric check (min_interval_hours is null or min_interval_hours > 0),
  interval_guidance_text text,
  suppress_alarms_within_interval boolean not null default false, -- post-taken soft guard
  watch_enabled boolean not null default true,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index user_stack_active_product_uidx
  on public.user_stack_items (user_id, product_id) where is_active = true;
create index user_stack_watch_product_idx
  on public.user_stack_items (product_id)
  where is_active = true and watch_enabled = true;

create table public.intake_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stack_item_id uuid not null references public.user_stack_items(id) on delete cascade,
  taken_on date not null,
  taken_at timestamptz not null default now(),
  status text not null default 'taken' check (status in ('taken', 'skipped')),
  source text not null default 'manual' check (source in ('manual', 'alarm', 'widget')),
  client_id uuid,
  created_at timestamptz not null default now()
);
create unique index intake_logs_client_id_uidx
  on public.intake_logs (user_id, client_id) where client_id is not null;
-- One row per stack item per local day (taken or skipped)
create unique index intake_logs_day_uidx
  on public.intake_logs (stack_item_id, taken_on);

create table public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, expo_push_token)
);

create table public.pending_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  query_text text,
  barcode text,
  ocr_text text,
  photo_path text,
  status text not null default 'open'
    check (status in ('open', 'cancelled', 'enriching', 'needs_review', 'promoted', 'rejected', 'duplicate')),
  matched_product_id uuid references public.products(id),
  enrichment jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- user may only open → cancelled; promote is service-role (trigger + RLS)

create table public.ingest_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  source_system text,
  status text not null check (status in ('running', 'succeeded', 'failed', 'partial')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb not null default '{}'::jsonb,
  error_message text,
  meta jsonb not null default '{}'::jsonb
);

create table public.issue_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  issue_id uuid not null references public.issues(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  stack_item_id uuid references public.user_stack_items(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'suppressed')),
  attempt_count int not null default 0,
  next_attempt_at timestamptz not null default now(),
  suppress_reason text,
  expo_ticket_id text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, issue_id, product_id)
);
-- Claim path: pending|failed (and stale sending) where next_attempt_at <= now()
create index issue_notifications_claim_idx
  on public.issue_notifications (status, next_attempt_at, created_at)
  where status in ('pending', 'failed', 'sending');

-- Feature flags / tunables (service write; client read via RPC)
create table public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
-- seed examples: ff_llm_match_assist=false, match_rerank_epsilon=0.08, ff_push_trust=true
```

### RLS (complete coverage)

**Rule:** every `public` table has `ENABLE ROW LEVEL SECURITY`. No policy ⇒ deny for anon/authenticated (service role bypasses).

- **Catalog tables:** no SELECT policies for clients (RPC-only).
- **User tables:** owner-only `auth.uid() = user_id`.
- **intake_logs insert/update:** `WITH CHECK` that `stack_item_id` belongs to `auth.uid()`.
- **pending_products:** insert only `open` with null matched/enrichment; update guard trigger limits client to cancel.
- **issue_notifications:** select own only; no client write.
- **Grants:** revoke broad defaults; grant DML only on user tables; catalog tables no direct grants.

### Storage

- Bucket `match-photos`: private; path `{user_id}/{pending_id}.jpg`.
- Default: delete after successful match or 7 days if still open.
- Policies land with pending feature.

### Migration order

1. **PR2a:** Extensions + helpers + catalog + issues tables + deny-by-default RLS  
2. **PR2b:** User domain + profile trigger + intake uniques + user RLS  
3. **PR2c:** `definer_role` + SECURITY DEFINER RPCs + exclusive-branch + Trust-tier SQL tests + grants  
4. Cron SQL commented until secrets (with ingest PR)

### Storage / load estimates

| Entity | MVP estimate | Notes |
|--------|--------------|-------|
| products | 10k–50k+ | Phase 0 dependent |
| issues | hundreds–thousands | |
| stack / user | 5–30 items | |
| intake_logs | ~1 row/product/day | Model A |
| DAU | &lt; 1k early | |

---

## API / Interface Changes

Greenfield — all new.

| Operation | Mechanism |
|-----------|-----------|
| Auth | Supabase Auth **email OTP (primary)**; magic link secondary |
| Search / match | RPC `match_products` (+ rate limit) |
| Product detail | RPC `get_product_detail` |
| Home Today / Stack hydrate | RPC `get_my_stack_today` |
| App config / flags | RPC `get_app_config` |
| Stack CRUD / swap product | REST `user_stack_items` (RLS); invalidate `['stack-today']` |
| Check-in / undo | REST `intake_logs` upsert/delete + ownership; LWW offline |
| Pending submit / cancel | REST insert open; cancel only |
| Pending promote | Service role only |
| Manual issue link | `scripts/manual-link-issue.ts` (service role) |
| Device register | REST upsert `user_devices` |
| Account delete | Edge `account-delete` (JWT) |
| Match assist | Edge `match-assist` (JWT + flag) |
| Cron jobs | Edge + `x-cron-secret` + service Authorization |

### Edge contracts

**`POST /functions/v1/issues-sync`** (cron):

```json
// request: { "mode": "incremental" }
// response: { "run_id": "uuid", "upserted_issues": 12, "linked_products": 5, "enqueued_notifications": 3, "status": "succeeded" }
```

**`POST /functions/v1/issue-push`** (cron): `{ "sent": 40, "failed": 1, "suppressed": 3 }`

**`POST /functions/v1/match-assist`** (user JWT):

```json
// request: { "ocr_text": "...", "candidate_ids": ["uuid"] }
// response: { "ranked_ids": ["uuid"], "provider": "...", "model": "...", "latency_ms": 820 }
```

**`POST /functions/v1/account-delete`** (user JWT): purge profile, stack, logs, devices, pending, storage, suppress outbox, delete auth user via Admin API.

### Home Today client shape

```ts
const { data } = await supabase.rpc('get_my_stack_today', {
  p_taken_on: localTodayInProfileTz, // optional
});
// [{ stack_item_id, product: { name, brand_name, image_url, daily_dose_text, ... },
//    intake_today, trust_issues[], watch_enabled, started_at, schedule_times, ... }]
```

UI: taken/skipped/none; strong trust badge if confirmed &gt; 0; muted if only possible; 복용 기간 = `today - started_at` (client).

---

## Alternatives Considered

### 1) LLM-primary interpretation every scan

| Pros | Cons |
|------|------|
| 빠른 프로토타입 | 환각, 비용, 출처 없음 |

**Rejected** as primary path. LLM은 rank/pending only.

### 2) Separate search engine (OpenSearch / Typesense)

| Pros | Cons |
|------|------|
| 한국어 검색 튜닝 여지 | 인프라·동기화 비용 |

**Defer** until Postgres FTS/trgm miss p95 or quality fails.

### 3) External worker fleet vs Edge + pg_cron

| Pros (workers) | Cons |
|----------------|------|
| 긴 배치·재시도 유연 | 운영 복잡도 |

**MVP:** Edge + cron; bulk seed scripts/GHA. Revisit on timeouts.

### 4) Bare React Native vs Expo

| Pros bare | Cons |
|-----------|------|
| 네이티브 모듈 자유 | 속도·OTA·알림 보일러플레이트 |

**Choose Expo SDK 53** + EAS.

### 5) Server-scheduled dose push

| Pros | Cons |
|------|------|
| 서버 일관성 | 오프라인 실패, 타임존 복잡, 배터리 |

**Rejected** — local alarms for dose.

### 6) Auto-add best match without confirm

**Rejected** — Trust 정확도·오등록.

### 7) PostgREST table read on `products` vs RPC-only

| Pros table read | Cons |
|-----------------|------|
| 적은 SQL surface | 전체 카탈로그 스크래핑, 필드 제어 어려움 |

**Choose RPC-only (KD20)** + rate limits; residual scrape accepted.

### 8) Supabase Realtime for issues

**Defer** — open-app refetch + push covers critical path.

### 9) On-device embeddings / local catalog subset

**Out of scope MVP** — storage/sync cost; online RPC only.

### 10) Firebase (Auth/Firestore/FCM) vs Supabase

| Firebase pros | Cons for this product |
|---------------|----------------------|
| Mature push, large ecosystem | Weak relational joins for catalog/issues; custom security rules vs Postgres RLS; poorer fit for FTS/trgm + SECURITY DEFINER RPCs |

**Choose Supabase** for Postgres search, RLS, SQL tests, and single BaaS for catalog-heavy product.

### 11) OneSignal / raw FCM vs Expo Push

| Direct FCM/OneSignal | Cons |
|----------------------|------|
| Vendor dashboards | Extra SDKs; Expo workflow friction |

**Choose Expo Push** for Expo-managed tokens and unified iOS/Android path; can swap later without changing outbox schema (`expo_push_token` column may generalize to `push_token`).

### 12) Local-first DB (WatermelonDB / PowerSync)

**Defer** — online catalog is source of truth; only check-in offline queue needed MVP.

---

## Security & Privacy Considerations

### Threat model (MVP)

| Threat | Severity | Mitigation |
|--------|----------|------------|
| IDOR on stack/logs | High | RLS owner + intake stack ownership |
| Cross-user intake via FK | High | `WITH CHECK` stack owned by auth.uid() |
| Pending privilege escalation | High | Trigger + insert constraints; promote service-only |
| Public table without RLS | Critical | RLS on **all** public tables; CI |
| Service role in client | Critical | Never embed; CI grep |
| Cron abuse with anon key | High | `x-cron-secret` + service JWT |
| Bulk catalog scrape | High | RPC-only + rate limits + audit; **residual risk accepted** |
| PII in photos | Medium | Optional; delete-after-match; private bucket |
| Prompt injection via OCR | Medium | Rank-only LLM; no auto catalog write |
| False Trust push | High | KD23 Confirmed only; PR8 fixture gate |
| False Trust *negative* (empty) | High | Possible tier UI; coverage metrics; ops manual |
| Medical-advice liability | High | Disclaimers; factual Trust copy |
| Over-privileged DEFINER | High | `definer_role` minimal grants (KD27) |

### AuthN / AuthZ

- **Primary:** email OTP in-app (Supabase `signInWithOtp` + verify OTP UI). Session restore via secure storage.
- **Secondary:** magic link with Universal Links / App Links QA matrix (iOS Mail, Gmail, Android).
- User JWT for mutations and RPC execute.
- Default: authenticated required for match/detail (anon off).
- Ingest/push/cleanup: service role + cron secret.

### Data handling

- Account deletion purges all user rows + storage + auth user (**no residual intake/stack after delete**).
- Analytics: no full OCR text; no raw source payloads.
- Health-adjacent: stack/intake treated as **민감 가능 건강 관련 행태 정보** under KR personal-info posture — explicit consent language in privacy policy.

### Regulatory caution (Korea)

- **Not a medical device**; no diagnosis/treatment claims.
- Claims shown as **reported information** with `source_system` / source URL.
- Trust Confirmed: factual notice + `source_url`. Possible: always “미확인 가능 매칭”. Avoid clinical orders.
- Legal review before store submit.
- Privacy nutrition labels: health-related habits, identifiers, diagnostics.

### KR compliance checklist (legal/PO-owned)

| Item | MVP requirement |
|------|-----------------|
| Supabase project | **Target: `fxmxhcyfkokagplitdgi`** — [dashboard](https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi). **Region:** do not assume; confirm via Dashboard → Project Settings → Infrastructure (or `supabase projects list` / link). If region ≠ Korea, enable **국외 이전** privacy notice + consent. |
| 국외 이전 고지 | If project region ≠ KR, explicit notice + legal basis before store submit |
| Retention — active account | `intake_logs` retained while account active (habit history); raw source 90d |
| Retention — after delete | Immediate purge of profile, stack, intake, devices, pending, storage, outbox; auth user deleted |
| 만 14세 미만 | App 14+ store rating; no child accounts MVP |
| 공공데이터 재배포 | Phase 0 counsel: caching MFDS fields in commercial app DB + RPC display theory; link-out when redistrib blocked |
| Privacy policy sections | Collection items, purpose, retention, third parties (Supabase, Expo, Sentry), deletion, overseas transfer |
| Store privacy labels | Map data types before submit |

### Legal / consent surface matrix

| Consent / disclosure | Screen | When |
|---------------------|--------|------|
| Health info disclaimer | Onboarding + Settings | Before stack; store `disclaimer_accepted_at` |
| Health-adjacent personal info | Sign-up / privacy | Stack + intake purpose |
| Optional photo | Scan / pending | Before camera/upload |
| Push permission | Settings + first watch | System prompt |
| Local notification permission | First alarm enable | System prompt + OS delay copy |
| 국외 이전 (if applicable) | Privacy / sign-up | Before account create |
| Account / data deletion | Settings | Edge `account-delete` |
| Source attribution | Product / Trust | Always when data shown |

---

## Observability

### Logging

- Edge: structured JSON (`run_id`, job, counts, duration, error)
- `ingest_runs` durable history
- Client: Sentry; no PII

### Metrics

- match RPC latency (client + baseline script)
- Zero-result rate
- Pending open count
- issues_sync success; outbox pending age
- issue-push sent/fail/suppress reasons
- Check-in DAU
- **Funnels:** match → confirm rate; barcode miss → search conversion; local notif permission grant rate; watch enable rate
- **Push delivery (P1):** Expo receipt success rate; bad token deactivation count
- Trust: confirmed vs possible impressions

### Alerting

- `cron.job_run_details` failures last 24h
- issues_sync stale &gt; 36h
- outbox pending &gt; 1000 or oldest pending &gt; 2h
- match RPC 429 rate spike / scrape anomaly

### Perf artifact

`docs/perf-baseline.md` from `scripts/perf-match-baseline.ts`.

---

## Rollout Plan

### Milestones

| Milestone | Deliverable | Gate |
|-----------|-------------|------|
| **Phase 0 / PR0** | MFDS audit + fixtures | Exit criteria |
| **M0** | Expo + Auth + CI | Boot + login |
| **M1** | Migrations + RLS CI + seed fixtures | RLS pass; N products |
| **M2** | Search RPC + detail + **perf baseline** | p95 or waiver |
| **M3** | Stack + started_at + Home Today | Confirm-required add |
| **M4** | Barcode E2E | Scan → match → confirm |
| **M5** | Local alarms + Model A check-in | Offline alarm + sync |
| **M6** | Issues sync + link + Trust UI | Fixture precision gate |
| **M7** | Watch + remote push | Dev build push on fixture |
| **M8** | OCR stretch and/or pending | Unmatched → pending |
| **M9** | Legal, settings, account delete | Store checklist |

### Feature flags (`app_config`)

| Key | Default |
|-----|---------|
| `ff_llm_match_assist` | false |
| `ff_llm_issue_link` | false |
| `ff_ocr_enabled` | false |
| `ff_push_trust` | false until PR9 QA |
| `ff_anon_search` | **false (locked OFF — KD29 / OQ2)** |
| `match_rerank_epsilon` | 0.08 |

### Rollback

- Flags off; cron unschedule; Edge redeploy previous; EAS Update OTA; forward-only migrations.

### Dual-track calendar (normative)

| Track | Scope | Target | Gate for store claims |
|-------|-------|--------|------------------------|
| **Track A — App UX** | Scaffold → fixtures seed → search/stack/alarms/Trust UI/push on **synthetic** issues | **7–9 weeks** feature-complete dogfood | Features work on fixtures |
| **Track B — Production MFDS** | Phase 0 exit, counsel, live adapters, coverage metrics | **External dependency** (often &gt;1–2 weeks; buffer) | Live data + Confirmed push quality; **store Trust copy stays narrow (KD31)** regardless |

PR0 runs parallel to PR1–PR2a but **blocks live seed** (PR3 live adapter path). Store Trust wording is **already fixed** to narrow copy (OQ11); Track B does not unlock aggressive “즉시 알림” claims. If B slips: ship Track A with fixture Trust + same narrow copy / “데이터 연동 준비 중” as needed.

### Suggested calendar (solo / small team) — Track A

| Weeks | PRs | Notes |
|-------|-----|-------|
| 1 | PR0 start + PR1 + PR2a/2b | Auth OTP + schema split |
| 2 | PR2c + PR3 fixtures | RPC tests + seed |
| 2–3 | PR4 + PR6 parallel PR5 | Stack **not** blocked on barcode |
| 4 | PR5 finish + PR7 | Alarms contract QA on device |
| 5–6 | PR8 | Tiered Trust + fixtures; no push |
| 6–7 | PR9 | Push + EAS |
| 7–9 | PR10a–c + polish | OCR = optional PR10d / cut |

Slip strategy: cut OCR (PR10d) and enrichment-pass; keep barcode + tiered Trust UI + push.

---

## Risks

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| MFDS terms block redistribution | High | Medium | Phase 0; counsel; RPC minimal; link-out |
| Unstable issue→product joins | High | High | Link methods; Possible UI; ops manual |
| Trust hollow / false-negative | High | High | KD25 tiers; coverage %; store copy gate (Track B) |
| Wrong product in stack | High | Medium | Confirm sheet mandatory fields; swap product |
| False Trust push | High | Medium | KD23 Confirmed only; PR8 gate |
| Local alarm OS failure | High | Medium | Reliability contract; honest product copy |
| Magic-link / auth failure | High | Medium | **OTP primary** (KD24) |
| Expo push / EAS complexity | Medium | High | Dev builds; separate PR9 |
| Edge timeout full sync | Medium | High | Incremental cursor; full dump script-only |
| Korean search quality | Medium | Medium | name_normalized trgm; perf script |
| RPC catalog scrape | Medium | Medium | Rate limits; residual accepted |
| Photo PII | Medium | Low | delete-after-match |
| App perceived as medical device | High | Medium | Copy review; disclaimers |
| Incomplete barcode coverage | Medium | High | Search + confirm; pending; P1 map |
| Phase 0 / counsel slip | High | High | Dual-track; no Trust marketing until B |

---

## Open Questions

### Resolved

| # | Decision | Date |
|---|----------|------|
| **OQ1** | 브랜드명 **Vita Guard** 유지; scheme/bundle **`vitaguard`** | 2026-08-03 |
| **OQ2** | **`ff_anon_search` OFF** — search/detail only after login (KD29) | 2026-08-03 |
| **OQ3** | 카탈로그: 약관 허용 시 **full dump + quality flags** (KD10) | 2026-08-03 |
| **OQ10** | **구조화 간격 필드 MVP** (`min_interval_hours` catalog+stack, text fallback) — KD30; PR7 interval-aware alarms | 2026-08-03 |
| **OQ11** | Trust 스토어 카피 **좁게**: “공표 모니터링 + 가능 매칭 안내”; Confirmed 푸시 보수적; Possible 앱 내만 (KD31) | 2026-08-03 |
| **OQ12** | Supabase 타깃 프로젝트 **`fxmxhcyfkokagplitdgi`** ([dashboard](https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi)). Region = 해당 프로젝트 기존 리전 (대시보드에서 확인; non-KR 시 PIPA 국외 이전 고지) | 2026-08-03 |

### 제품/PO 입력이 필요한 항목 (still open)

| # | Question | Options | Impact |
|---|----------|---------|--------|
| OQ4 | OCR 엔진 (enabled 시) | Apple Vision / ML Kit / cloud | privacy/cost |
| OQ5 | Social login 타이밍 | post-MVP default / earlier if store requires | Auth UX; Apple Sign-In if other social |
| OQ6 | Pending 상태 사용자 노출 깊이 | detailed / minimal | 지원 부하 |
| OQ7 | 이후 모네타이제이션: free watch limit? | — | product |
| OQ8 | Expo SDK 53 이후 업그레이드 cadence | — | maintenance |
| OQ9 | Trust 카피 **세부 문구** legal 리뷰 (방향은 KD31 고정; 문장 polish) | legal | 규제 인식 |

*설계 고정: Model A; raw 90d; RPC-only; KD23–31; OTP primary; tiered Trust; structured intervals; device wall-clock alarms; anon search off; project fxmxhcyfkokagplitdgi.*

---

## References

- Supabase schedule functions (pg_cron + pg_net + Vault): https://supabase.com/docs/guides/functions/schedule-functions
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Expo Notifications: https://docs.expo.dev/versions/latest/sdk/notifications/
- Expo Camera / barcode (CameraView): https://docs.expo.dev/versions/latest/sdk/camera/
- Expo Push API: `https://exp.host/--/api/v2/push/send`
- Feature-Sliced Design: https://feature-sliced.design/
- 식품안전나라 / 식약처 공공데이터 (Phase 0에서 엔드포인트·약관 확정)
- 건강기능식품 관련 표시·광고 규제 주의 (의료기기·의약품 표현 금지)

---

## Implementation checklist (DoD MVP)

- [ ] Expo SDK 53 builds iOS/Android via EAS
- [ ] CI: lint, tsc, RLS tests (every public table has RLS)
- [ ] Auth **email OTP** primary; two-user isolation tests
- [ ] Pending: user cannot set `promoted` / `matched_product_id`
- [ ] Claims/ingredients seed fixtures + detail UI non-empty on fixtures
- [ ] Seeded catalog; `docs/perf-baseline.md` meets p95 or waiver
- [ ] `match_products` exclusive branches + **case-insensitive fuzzy** SQL tests
- [ ] Catalog RPCs owned by `definer_role`; no authenticated SELECT on `products`
- [ ] Product detail no `raw_payload`; Trust **confirmed + possible** (`manufacturer_matched`)
- [ ] `get_my_stack_today` hydrates Home/Stack; `get_app_config` returns jsonb map
- [ ] Claims wipe only `mfds_catalog`; barcode_map retains MFDS claims fixture
- [ ] Confirm sheet mandatory fields; product swap; barcode miss → search
- [ ] Barcode E2E (G7)
- [ ] Model A check-in (one row/day any status); undo; offline LWW
- [ ] Local notification reliability contract QA on real devices
- [ ] Issues sync; link fixtures; tiered Trust UI; manual-link script
- [ ] Outbox: reopen upsert; claim → `sending` lease; `failed` retry via `next_attempt_at`; no double-send
- [ ] Deep link `returnTo` after auth
- [ ] Pending + KR compliance checklist + account delete
- [ ] In-RPC `assert_rpc_rate_limit` on match/detail; residual multi-account scrape accepted
- [ ] No service role in client (CI grep)
- [ ] Cron reject missing `x-cron-secret`; incremental catalog-sync
- [ ] Phase 0 exit + Track B before production Trust marketing

---

## PR Plan

Each PR is independently reviewable and mergeable. **Track A** calendar **7–9 weeks**; **Track B** (Phase 0 live MFDS) is external. CI from PR1. Barcode is **parallel** to stack, not a hard gate.

### PR0 — Phase 0 MFDS gate

- **Title:** `docs: Phase 0 MFDS/foodsafetykorea audit and fixtures`
- **Files/components:** `docs/phase0-mfds-audit.md`, `scripts/fixtures/*` (incl. claims), Trust coverage metrics, counsel notes checklist
- **Dependencies:** none
- **Description:** Terms, field map (claims/ingredients), stable IDs, issue join keys, report_no cardinality, rate limits, coverage % Confirmed vs Possible. Exit before live seed & Trust marketing.

### PR1 — RN scaffold + OTP Auth + CI

- **Title:** `chore: Expo SDK 53 scaffold, email OTP Auth, pnpm, CI`
- **Files/components:** `apps/mobile/**`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, supabase client, OTP auth screens, `returnTo` deep-link helper, i18n
- **Dependencies:** none
- **Description:** Expo Router tabs, **email OTP primary**, session restore, TanStack Query, scheme `vitaguard`, deep-link auth gate. CI lint/tsc.

### PR2a — Catalog + issues schema + deny-by-default RLS

- **Title:** `feat(db): catalog and issues schema with RLS deny-by-default`
- **Files/components:** migrations for extensions, products/claims/ingredients/source_links, issues/links, ingest_runs, app_config; RLS enable all catalog/issue tables (no client SELECT)
- **Dependencies:** none (// PR1)
- **Description:** Core catalog/issue DDL + indexes (normalized trgm); no user tables yet.

### PR2b — User domain + RLS + intake uniques

- **Title:** `feat(db): profiles, stack, intake, devices, pending, outbox RLS`
- **Files/components:** user migrations, profile trigger, intake day unique, pending guard, issue_notifications + next_attempt_at, two-user RLS tests
- **Dependencies:** PR2a
- **Description:** Owner RLS; intake ownership checks; stack **KD30** interval columns; no product embed grants.

### PR2c — SECURITY DEFINER RPCs + SQL tests

- **Title:** `feat(db): definer_role RPCs match/detail/stack/config`
- **Files/components:** RPC SQL, grants, exclusive match + case tests, Trust tier filters, CI no SELECT on products
- **Dependencies:** PR2b
- **Description:** Full `match_products`, `get_product_detail`, `get_my_stack_today`, `get_app_config` owned by `definer_role`.

### PR3 — Catalog seed/ingest + adapters + perf harness

- **Title:** `feat(ingest): adapters, claims merge, seed, catalog-sync incremental`
- **Files/components:** adapters, content_hash helper, catalog-sync (cursor/partial), seed script, perf baseline, cron commented
- **Dependencies:** PR2c; live MFDS after PR0
- **Description:** Merge policy with claims/ingredients wipe-replace; ≥10k fixture seed; incremental Edge only.

### PR4 — Product search + detail UI

- **Title:** `feat(mobile): search and product detail via RPC`
- **Files/components:** entities/product, search feature, detail with claims/ingredients attribution
- **Dependencies:** PR1, PR2c, PR3 fixtures
- **Description:** Candidates show manufacturer; confirm sheet fields. M2 perf gate.

### PR5 — Barcode scan path (parallel to stack)

- **Title:** `feat(scan): CameraView barcode → match → confirm or search fallback`
- **Files/components:** scan-barcode feature, permissions, miss → “검색으로 찾기”
- **Dependencies:** PR4 (soft for shared confirm sheet)
- **Description:** Not a gate for PR6. EAS device QA.

### PR6 — Stack + Home Today

- **Title:** `feat(mobile): my stack, started_at, interval fields, today via get_my_stack_today`
- **Files/components:** stack features, confirm add, swap product, interval edit, today widget
- **Dependencies:** **PR4 + PR2c** (PR5 optional/parallel)
- **Description:** Hydrate only via RPC; copy product `min_interval_hours` on add; edit override; trust badges; started_at duration.

### PR7 — Local alarms + check-in (Model A) + structured interval

- **Title:** `feat(mobile): local dose reliability, interval guard, daily check-in`
- **Files/components:** schedule-alarms, check-in, ID scheme, permission UX, offline LWW, interval suppress UI
- **Dependencies:** PR6 (stack has `min_interval_hours` / `suppress_alarms_within_interval`)
- **Description:** schedule_times × schedule_days; device wall clock; **KD30** clash warn when fires closer than min interval; optional post-taken suppress; undo; real-device checklist.

### PR8 — Issues sync + linking + tiered Trust UI (**no push**)

- **Title:** `feat(trust): issues-sync, link SM, tiered Trust UI, manual-link script`
- **Files/components:** issues-sync, adapters, Trust widgets, `scripts/manual-link-issue.ts`, fixtures
- **Dependencies:** PR2c, PR3, PR6
- **Description:** Confirmed + Possible UI; outbox enqueue Confirmed only; reopen upsert tests; hard gate before PR9.

### PR9 — Watch + Expo remote push

- **Title:** `feat(push): devices, issue-push SKIP LOCKED, deep links, EAS`
- **Files/components:** issue-push, register-push, watch-toggle, Android channels, Expo payload
- **Dependencies:** PR7, PR8 gate green
- **Description:** Token refresh; suppress rules; deep links with returnTo.

### PR10a — Pending + storage

- **Title:** `feat(pending): unmatched queue and match-photos storage policies`
- **Files/components:** pending features, storage bucket policies
- **Dependencies:** PR4/PR5, PR6
- **Description:** User open/cancel only; delete-after-match.

### PR10b — Account delete + legal/compliance

- **Title:** `feat(compliance): account-delete, legal docs, consent matrix`
- **Files/components:** `account-delete` Edge, `docs/legal/*`, KR checklist, privacy labels map
- **Dependencies:** PR2b, PR1
- **Description:** Full purge; disclaimers; 국외이전 if needed.

### PR10c — Observability + flags hardening

- **Title:** `chore: Sentry, funnels, rate-limit notes, app_config seeds`
- **Files/components:** Sentry, analytics funnel events, config seeds, scrape monitoring
- **Dependencies:** PR1+
- **Description:** Production hardening without new product surfaces.

### PR10d — OCR optional (cut first if late)

- **Title:** `feat(ocr): optional on-device OCR tokens into match_products`
- **Files/components:** OCR feature behind `ff_ocr_enabled`
- **Dependencies:** PR5, PR4
- **Description:** Stretch; may ship post-MVP.

### PR dependency graph

```mermaid
flowchart LR
  PR0[PR0 Phase0 Audit]
  PR1[PR1 Scaffold OTP CI]
  PR2a[PR2a Catalog Issues]
  PR2b[PR2b User Domain]
  PR2c[PR2c Definer RPCs]
  PR3[PR3 Ingest Seed]
  PR4[PR4 Search UI]
  PR5[PR5 Barcode]
  PR6[PR6 Stack Home]
  PR7[PR7 Alarms Checkin]
  PR8[PR8 Issues Trust]
  PR9[PR9 Push]
  PR10a[PR10a Pending]
  PR10b[PR10b Legal Delete]
  PR10c[PR10c Observability]
  PR10d[PR10d OCR optional]

  PR0 -.->|gates live MFDS + Trust marketing| PR3
  PR1 --> PR4
  PR2a --> PR2b --> PR2c
  PR2c --> PR3
  PR3 --> PR4
  PR4 --> PR5
  PR4 --> PR6
  PR5 -.->|soft / parallel| PR6
  PR6 --> PR7
  PR6 --> PR8
  PR2c --> PR8
  PR7 --> PR9
  PR8 --> PR9
  PR5 --> PR10a
  PR6 --> PR10a
  PR9 --> PR10c
  PR1 --> PR10b
  PR2b --> PR10b
  PR4 --> PR10d
  PR5 --> PR10d
```

---

## Revision history

| Date | Author | Notes |
|------|--------|-------|
| 2026-08-03 | design-doc-writer | Greenfield MVP design: product + technical architecture for Vita Guard (Korea-first 건강기능식품). |
| 2026-08-03 | design-doc-writer | **rev.2** — design review: tiered Trust; alarm reliability contract; claims ingest; fuzzy case-fix; outbox upsert; OTP auth; PR splits; soft barcode dep; manual-link ops; full RPC SQL; content_hash; KR compliance; rate limits; dual-track calendar; matching residual risks; iOS push; schedule_days; check-in undo; ε/app_config; ER fix; OQ carry-forward; KD23–28; alternatives BaaS/push; observability funnels; definer_role; incremental sync; deep-link returnTo. |
| 2026-08-03 | design-doc-writer | **rev.3** — re-review: outbox claim/retry/`sending` lease + `next_attempt_at`; claims source-authoritative wipe; `get_app_config` SQL; in-RPC `rpc_rate_buckets`; Possible filter `manufacturer_matched`. |
| 2026-08-03 | design-doc-writer | **rev.4** — PO finals: OQ2 anon search OFF; OQ10 structured `min_interval_hours`; OQ11 narrow Trust store copy; OQ12 project `fxmxhcyfkokagplitdgi`; KD29–31. |
