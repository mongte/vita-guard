# Design: Scan 리치 콘텐츠 · 알람 다회차 UX · Community Intel

| Field | Value |
|-------|--------|
| **Title** | Scan post-match 리치 콘텐츠, 알람 다회차 기본값, Community social intelligence |
| **Author / Owner** | Engineering (mobile + backend); Part C deferred this quarter (no PO build) |
| **Date** | 2026-08-05 |
| **Revised** | 2026-08-05 (user decisions: Part C defer; OQ-A1 pregnancy chips + strong disclaimer) |
| **Status** | Draft — **P0/P1 approved for implementation**; Part C locked deferred this quarter |
| **Repo** | `vita-guard` · Supabase `fxmxhcyfkokagplitdgi` |
| **Related wiki** | [[알람-체크인]] · [[스키마-카탈로그]] · [[스키마-유저-도메인]] · [[Trust-Watch]] · [[Legal-컴플라이언스]] · [[카탈로그-ko-localization]] · [[키-결정-KD]] · [[설계-대안-OQ]] · [[Feature-Flags]] |

### Document tracks & ship readiness

| Track | Priority | Implement now? | Ship criterion |
|-------|----------|----------------|----------------|
| **B — Alarm multi-dose** | **P0 (highest)** | **Yes** — PR-S1–S4 | Does **not** require Reddit/legal OQs |
| **A — Rich detail** | P1 | **Yes** — PR-S5 (// P0) | Client compose; no community |
| **C — Community intel** | **Phase 2 — deferred this quarter (user 2026-08-05)** | **No** — do not start S11/S7–S10 this quarter unless explicitly reopened | Architecture sketch retained only; wiki Non-Goal “리뷰 크롤” unchanged; **not** a merge blocker for P0/P1 |

**This quarter scope lock:** implement **P0 alarm (S1–S4) + P1 rich detail (S5)** only. Part C PRs (S7–S11, S10) are **out of schedule** until PO reopens.

---

## Overview

스캔·검색으로 제품을 식별한 뒤 사용자는 **카탈로그 메타 나열**만 보고, 알람 추가 시에는 항상 **매일 09:00 단일 기본값**(`DEFAULT_SCHEDULE_TIMES`)으로 떨어진다. 카탈로그에 이미 있는 `timing_text` / `how_to_take_text` / `daily_dose_text` / `min_interval_hours`와 원료 교육 KB(`supabase/functions/_shared/i18n/ingredient-profiles-ko.ts`)가 있음에도 **소비층·내러티브·다회차 스케줄**로 연결되지 않는다.

본 설계의 **구현 우선순위**:

1. **알람 추가 UX (P0)** — 카탈로그 가이던스 파싱 → multi-select 다회차 → confirm에서 확정. 로컬 `expo-notifications` + `schedule_times[]` 정합.
2. **Scan / 제품 상세 리치 UI (P1)** — 소비층 칩 + 짧은 hero 내러티브 (catalog + curated edu).
3. **Community intel (Phase 2)** — 공식 API·counsel 게이트 후 내부화. Trust Watch와 엄격 분리. **비공식 스크래핑 Non-Goal**.

### Success metrics (alarm track north-star)

| Metric | Target (dogfood, 2 weeks post-S3) | How |
|--------|-----------------------------------|-----|
| % stack adds with `schedule_times` ≠ `['09:00:00']` alone when catalog signals multi-dose | **≥ 50%** of multi-signal products | funnel `alarm_defaults_source` + times count |
| Forced edit-sheet open rate after add | **↓** vs baseline (today ~100% via `?edit=`) | navigation event |
| Clash-ack rate on confirm | Monitor only (no target) | funnel |

Community dogfood (if/when): product link rate; empty RPC rate under flag on.

---

## Background & Motivation

### Current state (코드·스키마 기준)

| Area | Today | Pain |
|------|--------|------|
| Product detail | `ProductDetailPage` — dose/timing MetaRow, claims, ingredients, `resolveProductEdu`, Trust badges | 소비층·짧은 hero 내러티브 없음; thin banner만 |
| Confirm add | `ConfirmProductSheet` — identity + dose; alarm = static “매일 09:00” (`ko.alarms.defaultScheduleShort`); **alarm block hidden on swap** (`!isSwap`) | 카탈로그 “하루 2회·식후”와 알람 불일치 |
| Stack insert | `addToStack`: missing **or empty** `scheduleTimes` → `DEFAULT_SCHEDULE_TIMES` `['09:00:00']` (empty array is **not** “no alarm”) | 카탈로그 미사용; “알람 없이” 불가 without API change |
| Swap insert | `swapStackProduct` omits `schedule_times`/`schedule_days` → DB default `'{}'` (**no** local alarms, not 09:00) | Swap loses schedule; no picker |
| Alarm edit | `EditStackItemSheet` free-text times; post-add `router.replace(...?edit=id)` always | extra step; free-text multi UX |
| Local schedule | `features/dose-alarms/schedule.ts` multi-slot × multi-day; `IOS_PENDING_SOFT_CAP = 56` | UX/defaults are single-slot; soft-cap → rolling7 |
| Suppress | `suppress_alarms_within_interval` default **false** on add; after taken, suppresses **all** fires until `takenAt + minInterval` | multi-dose evening can be cancelled after morning taken |
| Catalog fields | free-text dose/timing; no structured slots | need client parser |
| Edu SoT | `supabase/functions/_shared/i18n/ingredient-profiles-ko.ts` (Edge + mobile via Metro) | no `segments` field yet |
| Tests | mobile: lint/typecheck only; **adapter tests under `scripts/`** (`tsx test-adapters.ts`) | no Jest/Vitest in `apps/mobile` |
| Community | 제품-개요 Non-Goal “리뷰 크롤” | no path; Trust confusion risk |
| Legal | KD13; Trust Confirmed push only; legal docs **draft stubs** (`status: review`) | UGC surface expands counsel surface |

### Why now

- Dogfood: scan → detail → confirm → stack 가 습관 루프 핵심; 알람 기본값이 제품과 무관해 수정 마찰 (**P0**).
- 상세에 소비 맥락이 부족하면 제품 이해 비용↑ (**P1**, parallel).
- Community는 별 트랙; legal/ToS 미해결 시 **알람 구현을 막지 않음** (Phase 2).

---

## Goals & Non-Goals

### Goals

| ID | Goal | Track |
|----|------|-------|
| **G-B1** | 스택 추가 시 알람 기본값을 카탈로그 가이던스에서 유도 | P0 |
| **G-B2** | **하루 다회차 multi-select**; N개 시각 → `schedule_times[]` | P0 |
| **G-B3** | KD8/KD26/KD30 유지; empty/no-alarm write contract 명시 | P0 |
| **G-B4** | Swap도 schedule 저장 + picker; 재파싱 정책 고정 | P0 |
| **G-A1** | 소비층 칩 + 짧은 hero 내러티브 (출처·면책) | P1 |
| **G-A2** | 소스 우선순위: catalog → curated profiles → (Phase 2) community | P1 |
| **G-C1** | Community architecture sketch: acquire → normalize → store → surface | Phase 2 |
| **G-C2** | Trust 분리; official APIs only; counsel gates | Phase 2 |

### Non-Goals

| ID | Non-Goal |
|----|----------|
| **NG1** | 의료 진단·상호작용 안전 점수·질병 치료/예방 주장 |
| **NG2** | Reddit/포럼 **비공식 HTML 스크래핑**, 로그인 우회, CAPTCHA 우회 |
| **NG3** | Community → Trust Confirmed 푸시 |
| **NG4** | Check-in Model B (회차별 체크인) |
| **NG5** | 서버 스케줄 복용 푸시 |
| **NG6** | 전 세계 커뮤니티 전량 인덱싱 / 실시간 소셜 피드 |
| **NG7** | 유저 리뷰 플랫폼 (별점 CRUD) |
| **NG8** | 모바일 Reddit/API 키 |
| **NG9** | Part C production ingest / S7–S11 **this quarter** (deferred); any future ingest still requires counsel + OQ-C1 |
| **NG10** | “임신·수유에 안전/적합”  orth claims; community-sourced pregnancy suitability; chips without adjacent strong disclaimer (see KD-S18) |

---

## Proposed Design

### High-level architecture

```mermaid
flowchart TB
  subgraph Client["apps/mobile FSD"]
    Scan[scan-barcode / search]
    Detail[ProductDetailPage]
    Confirm[Confirm two-step: identity → schedule]
    StackEdit[EditStackItemSheet]
    DoseLocal[dose-alarms reconcile]
  end

  subgraph Catalog["Catalog SoT"]
    Products[(products + claims + ingredients)]
    RPC[get_product_detail / match_products]
    Edu["ingredient-profiles-ko.ts shared"]
  end

  subgraph Community["Phase 2 — gated"]
    Ingest[community-ingest]
    Raw[(community_raw_documents minimal)]
    Norm[(community_signals + links)]
    Sum[(product_community_summaries)]
  end

  subgraph Trust["Trust Watch — separate"]
    Issues[(issues + product_issue_links)]
    Push[issue-push Confirmed only]
  end

  Scan --> Detail
  Detail --> RPC
  RPC --> Products
  Detail --> Edu
  Detail --> Confirm
  Confirm --> DoseLocal
  Confirm -.->|optional fine-tune| StackEdit
  StackEdit --> DoseLocal

  Ingest -.->|counsel + OQ-C1| Raw
  Raw --> Norm --> Sum
  Sum -.->|ff_community_intel| Detail
  Issues --> Detail
  Issues --> Push
```

---

## Part A — Scan / 제품 상세 리치 콘텐츠 (P1)

### A.1 Problem framing

현재 `ProductDetailPage`는 식별, dose MetaRows, product_type/edu cards, claims, Trust, thin banner를 이미 보여준다.  
**갭:** 소비층 맥락 칩 + 한 화면 상단에서 읽히는 **짧은** 내러티브 (중복 카드 없이).

### A.2 Data model (client view model)

```ts
// entities/product — display enrichment (not medical advice)
type ProductNarrative = {
  /** Hero only: 2–3 lines max; ko primary */
  summary_ko: string;
  source: 'catalog_fields' | 'ingredient_profile' | 'community_summary' | 'manual';
  attribution?: string;
};

type ConsumerSegment = {
  id: string;
  label_ko: string;
  /** curated = profile/manual; inferred = heuristic (safe list only); community = Phase 2 soft */
  confidence: 'curated' | 'inferred' | 'community';
};
```

**표시 우선순위:** (1) catalog compose (2) curated profiles (3) community blurb Phase 2, separate card.

### A.3 소비층 (target consumer segment)

**Vocabulary (curated):**

| id | label_ko | Auto-chip MVP? |
|----|----------|----------------|
| `general_adult` | 성인 일반 | yes (default) |
| `office` | 직장·일상 | yes if profile |
| `sport_recovery` | 운동·회복 | yes if profile |
| `bone_joint` | 뼈·관절 관심 | yes if profile |
| `beauty_skin` | 피부·미용 관심 | yes if profile |
| `vegan` | 비건·채식 | yes if profile |
| `senior` | 시니어 관심 | yes if profile/heuristic (general interest only — no disease claims) |
| `pregnancy_interest` | 임신·수유 관심 | **Yes if data supports** (profile `segments` or strong curated alias match) — **KD-S18** |

**Rules:**

- Auto chips from `IngredientProfile.segments?: string[]` on **shared** profiles + safe inferred set above.
- Max 1–3 chips.
- **Default chip tap / footer** (all segments): `ko.product.segmentDisclaimer` — 일반 정보이며 개인 적합성을 의미하지 않음.
- **`pregnancy_interest` present → mandatory adjacent disclaimer** (not only global product footer):
  - Show immediately under the chip row (always visible when chip shown, not only on tap).
  - i18n keys (PR-S5):
    - `ko.product.segmentPregnancyDisclaimer` — 예: “임신·수유 관련 표시는 **관심 맥락 안내**일 뿐이며, 섭취 적합·안전·의사 조언을 대체하지 않습니다. 섭취 전 라벨과 전문가 상담을 권장합니다.”
    - `ko.product.segmentPregnancyChipHint` (optional short chip subtitle) — 예: “관심 · 의료 조언 아님”
  - **Forbidden copy:** “임신 중 안전”, “임산부 추천”, “수유부 필수”, community-derived pregnancy safety.
- Community tags (Phase 2 only, deferred): soft only; **never** label pregnancy suitability from UGC.

### A.4 Narrative composition & UI hierarchy (anti-duplication)

**Hierarchy (KD-S19):**

1. **Hero narrative** — max 2–3 lines composing *one* of: top product_type line **or** one edu one-liner **or** “용량·시점 요약 한 문장”. **Does not** re-list full MetaRow values.
2. **Keep structured MetaRows** (daily dose / how to take / timing / interval) — source of truth for scanning label-like fields.
3. **Keep ingredient edu cards** only when richer than the hero one-liner (if hero used that summary, skip repeating same text in edu section or collapse edu to “더 보기”).
4. **Claims / Trust / thin banner** unchanged placement.

Template (compose, never invent MFDS 기능성):

```text
{productType or form} · {one-line timing/dose gist}
// e.g. "오메가3 보충제 · 하루 1회, 식후 권장 표기"
출처 칩: 카탈로그 / 원료 안내 (식약처 기능성 아님)
```

### A.5 Files (correct paths)

| Path | Role |
|------|------|
| `supabase/functions/_shared/i18n/ingredient-profiles-ko.ts` | **SoT** — add `segments?: string[]` to `IngredientProfile`; Edge resolve + mobile share |
| `apps/mobile/src/entities/product/ingredient-edu.ts` | Import shared profiles; `resolveProductEdu` |
| `apps/mobile/src/pages/product-detail/ProductDetailPage.tsx` | Chips + hero narrative |
| `apps/mobile/src/entities/product/narrative.ts` (new, optional) | Compose helper |
| `apps/mobile/src/shared/i18n/ko.ts` | Copy incl. `segmentDisclaimer`, `segmentPregnancyDisclaimer` |

**No** `entities/product/ingredient-profiles-ko.ts` (does not exist).

### A.6 API / flags

- **Phase A (PR-S5):** client-only compose — **no RPC change**, **no feature flag** (always on once shipped).
- **Phase B (optional PR-S6):** `get_product_detail` may return `consumer_segments` / `narrative`; client prefers server when present.
- Flag `ff_product_narrative` is **not used** unless we need kill-switch later; default = always on for A.

---

## Part B — 알람 추가 UX (P0, highest priority)

### B.1 Current gap

```text
ConfirmProductSheet
  → addToStack({ minIntervalHours, intervalGuidanceText })  // no times
  → empty/missing times coerced to ['09:00:00']             // Issue: [] ≠ off
  → router.replace stack?edit=id                            // forced edit
  → EditStackItemSheet free-text

Swap: alarm UI hidden; insert without schedule → DB '{}'
```

Scheduler already supports multi-slot. Gap = **write contract + picker + layout + nav**.

### B.2 Proposed flow (two-step confirm)

```mermaid
sequenceDiagram
  actor U as User
  participant D as ProductDetail
  participant C as Confirm two-step
  participant API as addToStack / swapStackProduct
  participant L as reconcileDoseAlarms

  U->>D: 스택에 추가 / 교체
  D->>C: Step 1 identity
  U->>C: 확인 → Step 2 schedule
  C->>C: parseDoseScheduleDefaults(product)
  Note over C: multi-select pre-checked; sticky CTA
  U->>C: toggle slots / custom / days / optional 알람 없이
  U->>C: 저장
  C->>API: scheduleTimes per write contract
  C->>L: invalidate → reconcile
  C->>U: stack tab + toast (no forced ?edit=)
```

**Layout (KD-S20) — Issue 7:**

- **Two-step bottom sheet** (not one scroll of everything):
  - **Step 1 — 제품 확인:** identity fields + dose read-only summary; primary CTA “다음: 알람 설정”.
  - **Step 2 — 알람 설정:** guidance text, multi-select chips, times preview, day chips, clash ack, “알람 없이 추가” toggle; sticky footer Cancel / 추가 완료.
- Sheet `maxHeight: '90%'`; step 2 body scrolls; **actions always visible** (not inside 340px fields scroller).
- Remove or raise obsolete `fields maxHeight: 340` that clips schedule.
- QA phone: assert schedule step visible without relying on scroll-past-identity alone; scroll-to-schedule not required because step 2 is dedicated.

**Interim fallback (if step UI slips):** prefilled Edit sheet only (Alt 7) — still better than static 09:00; do not ship broken empty-array opt-out.

### B.3 Catalog → schedule defaults (deterministic algorithm)

Module: `apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts`  
**Tests:** `scripts/test-catalog-schedule-defaults.ts` via `tsx` (same pattern as `test-adapters.ts`) — **not** apps/mobile Jest (none exists).

#### Monorepo import boundary (KD-S26 / KD-S27) — required for PR-S1

`scripts/tsconfig.json` includes only `./**/*.ts` and `../supabase/functions/_shared/**/*.ts` — **not** `apps/mobile/**`. Existing scripts never import FSD modules. Therefore:

| Rule | Detail |
|------|--------|
| **Location** | Pure parser stays under `apps/mobile/src/features/dose-alarms/` (FSD feature ownership) |
| **Imports in parser + deps** | **Relative only** (`./interval-guard`, `./notification-ids`). **No `@/` aliases**, no React, no `expo-*` |
| **Dep purity** | Reuse existing pure helpers: `interval-guard.ts` / `notification-ids.ts` already have no Expo imports (only local relative). Do **not** import `schedule.ts` (uses expo-notifications) |
| **Scripts test import** | `import { parseDoseScheduleDefaults } from '../apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts'` (or `.js` extension if NodeNext requires — match repo `tsx` style) |
| **Optional tsconfig** | May extend `scripts/tsconfig.json` `include` with `../apps/mobile/src/features/dose-alarms/{catalog-schedule-defaults,interval-guard,notification-ids}.ts` for `tsc -p scripts` — **not required** for `tsx` runtime if relative path works |
| **Rejected** | Colocating parser under `scripts/` or `_shared` (splits FSD; mobile would import scripts) |

```ts
export type ParsedScheduleDefault = {
  times: string[];              // normalized "HH:MM:SS"
  days: number[];               // default [0..6]
  presetIds: SchedulePresetId[];
  source: 'structured' | 'heuristic' | 'fallback_0900';
  guidanceText: string | null;
  minIntervalHours: number | null;
  clashHints: IntervalClash[];
  frequencyN: number | null;    // extracted 1일 N회
};

/** Hard ceiling enforced by parser (KD-S11). */
export const MAX_SCHEDULE_TIMES = 6;
```

#### Algorithm (ordered — KD-S15)

1. **Normalize input strings** (trim, collapse whitespace; lowercase for EN match; keep KO as-is for regex).
2. **Extract frequency N** from `daily_dose_text` then `how_to_take_text` then `timing_text`:
   - Patterns: `하루\s*N회`, `1일\s*N회`, `일\s*N회`, `N\s*회\s*/\s*일`, `once daily`→1, `twice`→2, `three times`→3.
   - **Ignore pill/capsule counts:** `1회\s*N정|캡슐|알|개` does **not** change N (slot count ≠ tablet count).
   - If multiple N, take the **first** frequency-like match in priority field order.
3. **Extract time-of-day / meal modifiers** (set of flags): morning, noon, evening, night/bedtime, before_meals, after_meals.
4. **Choose anchor set:**
   - If N is null and only modifiers: map modifiers to presets (e.g. 취침전 → `[21:00:00]`).
   - If N known + `after_meals` (식후): use meal anchors truncated/padded to N  
     - N=1 → `[08:30:00]`  
     - N=2 → `[08:30:00, 19:30:00]`  
     - N=3 → `[08:30:00, 13:00:00, 19:30:00]`  
     - N≥4 → meal set + evening fill, then cap at step 6.
   - If N known + `before_meals`: `[08:00, 12:00, 18:00]` family.
   - If N known + no meal flag: even-ish day anchors from morning  
     - N=1 → `09:00`  
     - N=2 → `09:00, 21:00`  
     - N=3 → `09:00, 14:00, 21:00`.
   - **Conflict:** if both `취침전` and `N≥2`, keep N-based set and **ensure last slot ≥ 21:00** (replace last or push) rather than collapsing to single bedtime.
   - If only bedtime + N=1 → `[21:00:00]`.
5. **Apply `min_interval_hours`:** if set and adjacent anchors gap &lt; interval, re-space from first anchor by `min_interval_hours` (cap last ≤ 22:00); record `clashHints` via `findIntervalClashes` if still clashing.
6. **Hard-cap at 6 only (KD-S11):** `times = times.slice(0, MAX_SCHEDULE_TIMES)` (drop latest extras). **Parser does not soft-cap at 4.** Example: catalog `N=5` → parser returns **5** times (not 4). Soft “prefer ≤4” is **picker UX only** (see §B.4).
7. **Normalize** each time to `HH:MM:SS` zero-padded — same acceptance as `parseTimeParts` / Edit sheet.
8. **Fallback:** if no N and no modifiers → `times: ['09:00:00']`, `source: 'fallback_0900'`.
9. **Days:** default all days `[0..6]` unless future structured field says otherwise.
10. **structured path (optional later):** if `products.suggested_schedule_times` non-empty, skip heuristics (`source: 'structured'`); still hard-cap at 6.

**Golden fixtures (required in PR-S1):**

- From `scripts/fixtures` / adapter tests: `1일 2회` + `식후` + `minIntervalHours: 8`
- `1일 2회, 1회 2정` + `식후` → **2 slots** (ignore 2정)
- `하루 1회` + `취침전` → single 21:00
- `하루 3회` + empty timing → 3 anchors
- empty all → 09:00 fallback
- Synthetic `하루 5회` → **5** times (not soft-capped to 4); `하루 8회` → **6** (hard-cap)
- Plus ≥5 real MFDS-like KO samples in test file comments

**Preset wall-clock anchors (device local, not server TZ):**

| Preset | Time |
|--------|------|
| morning / after_breakfast | 08:30 or 09:00 |
| noon / after_lunch | 13:00 |
| evening / after_dinner | 19:30 |
| night / bedtime | 21:00 |

### B.4 AlarmSchedulePicker + limits

`features/dose-alarms/AlarmSchedulePicker.tsx` — used in confirm **step 2** and Edit sheet.

| Constraint | Value | Rationale |
|------------|--------|-----------|
| **Hard max times / item** | **6** (`MAX_SCHEDULE_TIMES`) | Enforced by parser **and** picker reject >6; OS pressure |
| **Soft prefer ≤4** | Picker UX only | Not applied in `parseDoseScheduleDefaults`. When user has 4 selected, further preset chips: disable or toast “하루 4회면 충분해요 (최대 6)” — still allow up to 6 |
| Empty times on save | Only if **alarmsDisabled** (see write contract) | |
| Days | multi 0–6 | existing |
| Suppress on confirm | **Not shown**; remains **false** (KD-S16) | |

#### iOS pending soft-cap (KD-S17) — not solved by max-6 alone

Code: `IOS_PENDING_SOFT_CAP = 56` in `notification-ids.ts`.  
Weekly desired size ≈ `sum over items (times × days)`.

| Example | Weekly count | Mode |
|---------|--------------|------|
| 1 item × 6 × 7 | 42 | weekly OK |
| 3 items × 3 × 7 | 63 | **>56 → rolling7** |
| 5 items × 2 × 7 | 70 | rolling7 + may truncate to 56 fires |

**Design implications:**

- Multi-select becoming default makes **rolling7 common** — acceptable; document in QA.
- Picker may show soft warning if `itemsInStackEstimate × selectedTimes × selectedDays > 56` (optional, estimate from stack query if cheap).
- Do **not** claim max-6 protects multi-item stacks.
- Rolling IDs use `:d{offset}` suffix — cancel-by-prefix still works.

### B.5 Stack write path contracts (critical)

#### B.5.1 `addToStack` schedule semantics (KD-S13)

**Today (bug for “알람 없이”):**

```ts
// entities/stack/api.ts — current
input.scheduleTimes && input.scheduleTimes.length > 0
  ? input.scheduleTimes
  : [...DEFAULT_SCHEDULE_TIMES];  // [] → 09:00 !
```

**Target contract:**

| Input | Meaning | DB `schedule_times` |
|-------|---------|---------------------|
| `scheduleTimes` **omitted** / `undefined` | Use parser defaults or legacy 09:00 | non-empty from defaults |
| `scheduleTimes: ['09:00:00', …]` | Explicit times | as provided (normalized) |
| `scheduleTimes: []` **and** `alarmsDisabled: true` | **Intentional no alarms** | `'{}'` empty array |
| `scheduleTimes: []` **without** `alarmsDisabled` | **Invalid** — treat as omit → defaults (or throw in dev) | never silent empty |

Preferred API shape:

```ts
export type AddToStackInput = {
  // ...
  /** Explicit times; required unless alarmsDisabled */
  scheduleTimes?: string[];
  scheduleDays?: number[];
  /**
   * When true, persist schedule_times=[] and schedule_days=[] (or days ignored).
   * Must not fall back to DEFAULT_SCHEDULE_TIMES.
   */
  alarmsDisabled?: boolean;
};
```

Implementation change in `addToStack`:

```ts
if (input.alarmsDisabled) {
  scheduleTimes = [];
  scheduleDays = input.scheduleDays ?? []; // or []
} else if (input.scheduleTimes && input.scheduleTimes.length > 0) {
  scheduleTimes = input.scheduleTimes;
  scheduleDays = input.scheduleDays?.length ? input.scheduleDays : [...DEFAULT_SCHEDULE_DAYS];
} else {
  scheduleTimes = [...DEFAULT_SCHEDULE_TIMES];
  scheduleDays = input.scheduleDays?.length ? input.scheduleDays : [...DEFAULT_SCHEDULE_DAYS];
}
```

**Unit cases (scripts or stack API tests):** omit → 09:00; multi → multi; `alarmsDisabled` → `[]` **not** 09:00.

**Edit sheet:** empty times already allowed via `updateStackItem({ scheduleTimes: [] })` — keep; document parity (“clear all times = no alarms”).

#### B.5.2 Swap path (KD-S14)

| Today | Target |
|-------|--------|
| Confirm hides alarm when `isSwap` | **Show step 2 picker on swap** (same two-step) |
| `swapStackProduct` omits schedule → DB `{}` | Pass `scheduleTimes` / `scheduleDays` / `alarmsDisabled` on insert |
| No schedule on `SwapStackProductInput` | Extend type + insert row fields |
| Policy | **Re-parse new product** defaults into picker (do **not** auto-preserve old product’s times without user confirm). User may edit before save. |

Files: `entities/stack/schemas.ts`, `api.ts` `swapStackProduct`, `ConfirmProductSheet`, mutations.

QA: swap → multi times present on new `user_stack_items` row; local notifications scheduled.

### B.6 Multi-dose × Model A × suppress (KD-S16)

| Rule | Decision |
|------|----------|
| Check-in | **Model A** — one taken/skipped per item per local day (KD21) |
| Confirm copy | “알림은 여러 번 울릴 수 있어요. 오늘 체크인은 한 번이에요.” |
| `suppress_alarms_within_interval` on add/swap | **Always false** (default); **not exposed** on confirm |
| Edit sheet | Suppress remains advanced opt-in with warning: “켠 뒤 오늘 복용 체크하면 **남은 당일 알람도** 최소 간격 동안 억제될 수 있어요 (다회차 포함).” |
| Behavior change to “suppress only next clash” | **Out of scope** — keep current `suppressUntil` all-remaining semantics |
| Prefill | Never auto-enable suppress when multi-select |

QA row: 1일 2회 + min_interval 8 + suppress on + morning taken → evening suppressed (document expected).

### B.7 Post-add navigation (KD-S21)

| Today | Target for PR-S3 |
|-------|------------------|
| `router.replace(\`/(tabs)/stack?edit=${id}\`)` always | **`/(tabs)/stack` + success toast**; **no** forced `?edit=` when schedule step completed |
| E2E relied on edit sheet | Update `docs/qa-phone-e2e.md` / `qa-local-alarms.md`: assert times on stack row / reconcile, open edit manually if needed |

Optional: deep-link `?edit=` only if `alarmsDisabled` false **and** user tapped “알람 자세히 편집” secondary control.

### B.8 Files (alarm track)

| Path | Role |
|------|------|
| `features/dose-alarms/catalog-schedule-defaults.ts` | Parser — relative imports only (KD-S27) |
| `features/dose-alarms/interval-guard.ts`, `notification-ids.ts` | Pure deps of parser (no Expo) |
| `scripts/test-catalog-schedule-defaults.ts` + `scripts/package.json` script | Golden tests via `tsx`; relative import into mobile module |
| `scripts/tsconfig.json` (optional) | Include pure dose-alarms files for typecheck |
| `features/dose-alarms/AlarmSchedulePicker.tsx` | UI |
| `features/product-confirm/ConfirmProductSheet.tsx` | Two-step; swap schedule |
| `entities/stack/api.ts` / `schemas.ts` | Write contract; swap fields |
| `features/stack-edit/EditStackItemSheet.tsx` | Shared picker |
| `pages/product-detail/ProductDetailPage.tsx` | Nav after success |
| `shared/i18n/ko.ts` | Copy |
| `shared/observability/funnels.ts` | Typed alarm funnel helpers |
| `docs/qa-local-alarms.md`, `docs/qa-phone-e2e.md` | Expectations |

---

## Part C — Community / social intelligence (**Phase 2 — deferred this quarter**)

> **User decision 2026-08-05:** Part C is **deferred this quarter**. Do **not** start PR-S11 / S7–S10 (or community ingest) unless PO explicitly reopens.  
> Section retained for architecture foresight and legal Non-Goals only. Wiki Non-Goal “리뷰 크롤” unchanged.  
> **Near-term implementation = Tracks B (P0) + A (P1) only.**

### C.1 Positioning vs Trust Watch

| Dimension | Trust Watch | Community Intel |
|-----------|-------------|-----------------|
| Source | MFDS-class official | Official social APIs / licensed RSS / **manual ops** |
| Push | Confirmed only | **None** (MVP) |
| UI | Trust badges | Neutral “커뮤니티 시그널” |
| Tables | `issues`, `product_issue_links`, `issue_notifications` | **Never write** community rows into those |

### C.2 Acquisition policy & legal gates (strengthened)

#### Hard gates (KD-S22)

Before **any** long-lived dogfood **or** production job that **stores third-party UGC** (title, body, author, permalinks in DB):

1. Counsel review of Reddit Data API / commercial display terms (**OQ-C1** closed).
2. Privacy/terms draft updates (`Legal-컴플라이언스` still `status: review` — community expands surface).
3. Flag `ff_community_ingest` remains false until (1)(2).

**PR-S11 is a gate before PR-S8**, not only before UI.

#### Recommended sources

| Source | Method | Notes |
|--------|--------|-------|
| Reddit | Official API **after** commercial approval | Free tier ≠ display rights |
| YouTube | Data API v3 | Quota cost |
| News RSS | Licensed/public RSS | Lower risk |
| Manual / curated blurbs | Ops CMS | **Preferred v1 if Reddit stalls** (Alt 6) |
| KR cafes/DC | Only official API/partnership | No blind scrape |

#### Non-Goals (scraping) — unchanged NG2

#### MVP storage minimization (KD-S23) until OQ-C4

Prefer columns:

- `source_system`, `external_id`, `url` (permalink), `title`, `content_hash`, `published_at`, `fetched_at`
- **`body_text` NULL by default**; `raw_payload` omitted or minimal metadata only
- `author_handle` omit unless attribution legally required
- TTL: metadata 30–90d; no full-text mirror at scale

Full body + LLM summarize only after counsel answers OQ-C4.

### C.3 Pipeline (sketch)

Same acquire → normalize → link → aggregate → optional summarize flow; jobs stay Edge + pg_cron.

### C.4 Storage schema (sketch only — **do not merge this quarter**)

```sql
-- signal_type: never use 'issue_discussion' (Trust collision)
-- use: 'mention' | 'trend_spike' | 'topic_discussion' | 'safety_chat_mention'

create table public.community_raw_documents (
  id uuid primary key default gen_random_uuid(),
  source_system public.community_source not null,
  external_id text not null,
  url text,
  title text,
  body_text text,                 -- NULL default until OQ-C4
  language text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  content_hash text,
  raw_payload jsonb,              -- prefer null / minimal
  raw_payload_expires_at timestamptz not null default (now() + interval '30 days'),
  unique (source_system, external_id)
);

-- community_signals, product_community_links, product_community_summaries
-- as previously designed; RLS deny client SELECT; definer_role RPC only
```

**Never** write to `issues` / `product_issue_links` / `issue_notifications`.

### C.5 Linker confidence

Unchanged thresholds; ingredient_topic ≤0.5 product-level hide.

### C.6 UI surfaces (flagged)

Product detail community card; optional trending rail — distinct from Trust copy.

### C.7 Cost & rate limits (realistic)

| Item | Note |
|------|------|
| Reddit | **Commercial/display approval may be required**; budget contingency for paid tier or **denial → Alt 6** |
| Free rate limits | Not a license to cache full post bodies |
| Edge cron | 1–4×/day when enabled |
| LLM summary | Off until body storage allowed |

### C.8 Feature flags (complete inventory)

| Key | Default | Track | Meaning |
|-----|---------|-------|---------|
| `ff_community_intel` | `false` | C | Product detail community card |
| `ff_community_trending` | `false` | C | Trending rail |
| `ff_community_ingest` | `false` | C | Cron fetch (counsel-gated) |
| `ff_community_llm_summary` | `false` | C | LLM blurb |
| *(none)* | always on | A | Product narrative/segments after PR-S5 — **no** `ff_product_narrative` unless kill-switch added later |

PR-S5/S7 must update `docs/ops/app_config.md` + wiki `Feature-Flags.md` when seeds change.

### C.9 Community RPC auth & rate limits (KD-S24)

| RPC / field | Auth | Rate limit | Flag off |
|-------------|------|------------|----------|
| `get_product_detail.community` | authenticated only (**never anon**, even if `ff_anon_search` true in dogfood) | counts toward existing `get_product_detail` **120/user/hour** (no extra blob cost) | field `null` / omit |
| `get_community_trending` | authenticated only | **30/user/hour** new `rpc_limit_get_community_trending` in app_config | empty array `[]` |
| Personalization | MVP: **global** trending, not stack-personalized | — | — |

RLS: deny table SELECT; DEFINER RPCs only (KD20).

---

## API / Interface Changes

### Mobile stack write

```ts
type AddToStackInput = {
  productId: string;
  // ...
  scheduleTimes?: string[];
  scheduleDays?: number[];
  alarmsDisabled?: boolean; // [] only when true
};

type SwapStackProductInput = {
  stackItemId: string;
  newProductId: string;
  startedAt?: string | null;
  minIntervalHours?: number | null;
  intervalGuidanceText?: string | null;
  scheduleTimes?: string[];
  scheduleDays?: number[];
  alarmsDisabled?: boolean;
};
```

### Parser / picker

```ts
parseDoseScheduleDefaults(...): ParsedScheduleDefault;
AlarmSchedulePicker({ value, onChange, guidance, minIntervalHours, alarmsDisabled, onAlarmsDisabledChange });
```

### RPC (Phase 2 / optional A Phase B)

As above; community null-safe.

---

## Data Model Changes

| Change | When |
|--------|------|
| User domain schedule | **No migration** — `time[]` already multi; empty allowed at DB |
| Client `addToStack` / `swapStackProduct` | **Required** for P0 contracts |
| Optional `products.suggested_schedule_times` | Later |
| Community tables | **Do not merge this quarter** (Part C deferred) |

---

## Alternatives Considered

| # | Option | Result |
|---|--------|--------|
| **1** | Keep single 09:00; only improve Edit | **Rejected** as primary (friction) |
| **2** | Server-only schedule inference on insert trigger | **Defer** — client parse first |
| **3** | Unofficial Reddit scrape | **Rejected** NG2 |
| **4** | Fold community into Trust Possible | **Rejected** |
| **5** | On-device LLM narrative | **Defer** |
| **6** | **No live social v1:** manual/curated ops blurbs and/or licensed news RSS only | **Preferred contingency** if OQ-C1 fails |
| **7** | **Prefill Edit sheet only** (parser + `?edit=` with multi defaults; no confirm embed) | **Acceptable interim** if two-step layout slips; still needs write contract |
| **8** | **Ingredient-level trends only** (no `product_community_links`) | **Viable Phase 2 slim** — avoids false brand association |
| **9** | Server suggested_schedule only, no client heuristics | **Rejected** for P0 speed |

---

## Security & Privacy Considerations

| Threat | Severity | Mitigation |
|--------|----------|------------|
| Medical liability from community | High | Deferred this quarter; disclaimers; no Trust merge |
| Pregnancy segment misread as medical advice | Med | KD-S18 strong adjacent disclaimer + forbidden copy list; no community pregnancy claims |
| Reddit ToS / commercial misuse | High | KD-S22 gate before ingest; minimal storage |
| Empty schedule bug → unexpected alarms | High | KD-S13 write contract + tests |
| PII in UGC | Med | No body by default; scrub; short TTL |
| Catalog scrape via new RPCs | Med | Auth + quotas; never anon community |
| API keys on device | Med | Edge secrets only |
| False product–post links | Med | Confidence + manual |
| Multi-item notification pressure | Med | rolling7; soft-cap docs; optional warning |

---

## Observability

Extend **`shared/observability/funnels.ts`** with typed helpers (no product names; `product_id` ok):

```ts
export const alarmFunnel = {
  defaultsParsed: (p: {
    source: 'structured' | 'heuristic' | 'fallback_0900';
    times_count: number;
    frequency_n?: number | null;
  }) => emit('alarm_defaults_parsed', p),
  scheduleConfirmed: (p: {
    times_count: number;
    days_count: number;
    alarms_disabled: boolean;
    mode: 'add' | 'swap';
  }) => emit('alarm_schedule_confirmed', p),
  clashAck: () => emit('alarm_interval_clash_ack'),
  softCapWarning: (p: { projected_weekly: number }) =>
    emit('alarm_soft_cap_warning', p),
};
```

Community (Phase 2): ingest structured logs + `community_rpc_empty`.

PR-S3 ships alarm funnels; PR-S12 hardens monitoring.

---

## Rollout Plan

| Stage | Gate | Audience |
|-------|------|----------|
| S1–S3 alarm | none legal | all after merge |
| S4 edit picker | after S2 | all |
| S5 narrative | none | all |
| S7–S11 community | **Deferred this quarter** (user 2026-08-05) | do not start |
| Future S8 ingest | S11 + OQ-C1 when Part C reopened | not this quarter |

**Rollback:** client revert for alarms (data multi-times still valid); community flags false.

**Dogfood criterion for S3 without S4:** Edit free-text still works; multi-dose from confirm is enough for P0 value.

---

## Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Heuristic wrong times | Med | Algorithm + goldens; easy edit; under-select |
| `[]` still defaulting to 09:00 | **High** | KD-S13 + tests |
| Swap without schedule API | **High** | KD-S14 |
| Suppress kills evening dose | Med | Default off; warning copy |
| Soft-cap / rolling7 surprise | Med | KD-S17 docs + QA |
| Confirm overflow | Med | Two-step layout KD-S20 |
| Community legal delay | Med | Phase 2; P0 independent |
| Narrative duplicates edu | Low | Hierarchy A.4 |
| Pregnancy chip liability | Med | Allowed with **adjacent** strong disclaimer (KD-S18); forbid safety claims |

---

## Open Questions

| # | Question | Owner | Status |
|---|----------|-------|--------|
| OQ-A1 | Pregnancy segment auto chips? | — | **Resolved 2026-08-05** — allow inferred chips + **강화 면책** (KD-S18) |
| OQ-B1 | Post-add navigation? | — | **Resolved** — stack + toast (KD-S21) |
| OQ-B2 | Persist `suggested_schedule_times` on products? | Eng | **Open / optional** — not blocking P0 |
| OQ-C1 | Reddit commercial/display terms for app? | Legal/PO | **Deferred with Part C** (not this quarter; not blocking P0/P1) |
| OQ-C2 | KR sources v1 allowlist? | PO | **Deferred with Part C** |
| OQ-C3 | Sentiment analysis ever? | PO | **Deferred with Part C** (recommend never for first community MVP) |
| OQ-C4 | Body text storage vs title+permalink only? | Legal | **Deferred with Part C** |

**User resolved 2026-08-05:** (1) Part C / Community intel **deferred this quarter** — P0 alarm + P1 rich detail only; do not start S11/S7–S10 unless explicitly reopened. (2) OQ-A1 **허용하되 면책 강화** — `pregnancy_interest` auto/inferred chips allowed when data supports; mandatory adjacent medical-disclaimer copy (`segmentPregnancyDisclaimer`); still not medical advice; no “safe for pregnancy” claims; no community-sourced pregnancy suitability.

---

## Key Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| **KD-S1** | Multi-dose UX in confirm (two-step); catalog prefill | Highest priority friction |
| **KD-S2** | Client pure parser first; optional DB structured later | Fast iteration |
| **KD-S3** | Check-in Model A; multi times ≠ multi check-ins | KD21 |
| **KD-S4** | Curated segment vocabulary; community soft only | Medical posture |
| **KD-S5** | Narrative never invents MFDS 기능성 | KD13 |
| **KD-S6** | Community ≠ Trust | KD25/KD31 |
| **KD-S7** | Official APIs only; scrape Non-Goal | Legal |
| **KD-S8** | Community metadata TTL; minimize body | PII |
| **KD-S9** | Community flags default false | KD28 |
| **KD-S10** | RPC-only community exposure | KD20 |
| **KD-S11** | **Hard max = 6** for parser return value and picker accept. **Soft ≤4 is picker UX only** (copy/chip nudge); parser returns `min(N, 6)` and **never** silently truncates to 4. Constant: `MAX_SCHEDULE_TIMES = 6`. | Deterministic parser; multi-dose N=5 kept; OS pressure ceiling |
| **KD-S12** | Unparseable → 09:00 fallback | Backward compatible |
| **KD-S13** | **Write contract:** `alarmsDisabled` → `[]`; empty without flag → defaults; never silent `[]`→09:00 for opt-out | Fixes addToStack bug class |
| **KD-S14** | **Swap:** show picker; re-parse new product; extend `swapStackProduct` schedule fields | Fixes drop-to-empty DB |
| **KD-S15** | **Parser ordered algorithm** (§B.3); ignore `1회 N정` for slot count | Deterministic PR-S1 |
| **KD-S16** | **Suppress default false**; hidden on confirm; warn in edit for multi-dose | Avoid surprise cancel |
| **KD-S17** | Soft-cap 56; multi-item → rolling7 expected; max-6 insufficient alone | Code reality |
| **KD-S18** | **Pregnancy/nursing chips allowed** when profile/heuristic supports `pregnancy_interest`; **mandatory adjacent** strong disclaimer (`ko.product.segmentPregnancyDisclaimer`) under chip row; forbid safety/suitability claims; never from community UGC | User 2026-08-05; KD13 posture via copy not omission |
| **KD-S19** | Hero narrative 2–3 lines; keep MetaRows; avoid triple edu | Hierarchy |
| **KD-S20** | **Two-step confirm** identity → schedule; sticky CTA | Layout capacity |
| **KD-S21** | Post-add: **stack + toast**, no forced `?edit=` | Remove extra step |
| **KD-S22** | Counsel + OQ-C1 **before ingest** (not only UI) | ToS/privacy |
| **KD-S23** | Store title+permalink+ids by default; body null | OQ-C4 conservative |
| **KD-S24** | Community RPC auth-only; trending 30/h; detail field in 120/h budget | KD20 ops |
| **KD-S25** | Part C = Phase 2 **deferred this quarter** (user 2026-08-05); no S7–S11 this quarter; P0/P1 only | Scope lock |
| **KD-S26** | Parser tests under **`scripts/` + tsx**, not apps/mobile Jest | Repo culture |
| **KD-S27** | **Monorepo boundary:** parser lives in `apps/mobile/.../dose-alarms/`; pure TS + **relative imports only** (no `@/`, no Expo). Scripts test imports via `../apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts`. Optional `scripts/tsconfig` include for those pure files only. | `scripts/tsconfig` does not include mobile; `@/` breaks `tsx` from scripts |

---

## References

- Wiki: `알람-체크인`, `스키마-카탈로그`, `스키마-유저-도메인`, `Trust-Watch`, `Legal-컴플라이언스`, `키-결정-KD`, `Feature-Flags`, `카탈로그-ko-localization`, `제품-개요`, `모바일-FSD`
- Code:  
  - `apps/mobile/src/pages/product-detail/ProductDetailPage.tsx`  
  - `apps/mobile/src/features/product-confirm/ConfirmProductSheet.tsx`  
  - `apps/mobile/src/features/stack-edit/EditStackItemSheet.tsx`  
  - `apps/mobile/src/features/dose-alarms/schedule.ts`, `notification-ids.ts` (`IOS_PENDING_SOFT_CAP = 56`), `interval-guard.ts`  
  - `apps/mobile/src/entities/stack/api.ts`, `schemas.ts`  
  - `apps/mobile/src/shared/observability/funnels.ts`  
  - `supabase/functions/_shared/i18n/ingredient-profiles-ko.ts`  
  - `supabase/migrations/20260803140000_user_domain.sql`  
  - `scripts/test-adapters.ts`, `scripts/package.json`  
- Docs: `docs/ops/rate-limits-and-scrape-monitoring.md`, `docs/qa-local-alarms.md`, `docs/legal/*`

---

## PR Plan

P0 alarm + P1 detail are the **only** near-term PR tracks. Community PRs (S7–S11, S10) are **deferred this quarter** (user 2026-08-05) — do not start unless PO reopens Part C.

### PR-S1 — Catalog schedule defaults parser + scripts tests

| | |
|--|--|
| **Title** | `feat(alarms): parse catalog dose timing into schedule defaults` |
| **Files** | `apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts` (**relative imports only** to `./interval-guard`, `./notification-ids`; export `MAX_SCHEDULE_TIMES = 6`); `index.ts` export; **`scripts/test-catalog-schedule-defaults.ts`** (import via `../apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts`); `scripts/package.json` → `"test:catalog-schedule": "tsx test-catalog-schedule-defaults.ts"`; optional `scripts/tsconfig.json` `include` for pure dose-alarms files; golden cases (`1일 2회`+`식후`+interval 8, `1회 2정` ignore, N=5→5, N=8→6, etc.) |
| **Depends on** | — |
| **Description** | Implement §B.3 ordered algorithm + **KD-S11/S27**. Pure TS, no UI, no `@/` in parser graph. Verify `pnpm --filter scripts test:catalog-schedule` (or `cd scripts && npm run test:catalog-schedule`) runs under `tsx` without Metro/`@/` resolution. |

### PR-S2 — AlarmSchedulePicker

| | |
|--|--|
| **Title** | `feat(alarms): multi-select AlarmSchedulePicker UI` |
| **Files** | `AlarmSchedulePicker.tsx`, `ko.ts` |
| **Depends on** | PR-S1 |
| **Description** | Presets, custom time, days, clash ack, alarms-disabled toggle. Enforce hard max 6; soft prefer-≤4 is UX nudge only (KD-S11). Optional projected weekly soft-cap warning (KD-S17). |

### PR-S3 — Confirm two-step + write contract + swap schedule (P0 ship)

| | |
|--|--|
| **Title** | `feat(stack): multi-dose confirm schedule + add/swap write contracts` |
| **Files** | `ConfirmProductSheet.tsx` (two-step; **swap shows schedule**); `entities/stack/api.ts` (`alarmsDisabled`, empty-array semantics); `schemas.ts` `AddToStackInput` / **`SwapStackProductInput` + swap insert columns**; mutations; `ProductDetailPage.tsx` nav (**stack + toast**, drop forced `?edit=`); `funnels.ts` alarm helpers; `qa-local-alarms.md`, `qa-phone-e2e.md` |
| **Depends on** | PR-S1, PR-S2 |
| **Description** | Full P0 path. Unit/script cases for omit / multi / alarmsDisabled. QA swap multi times. **Dogfood OK without S4.** |

### PR-S4 — EditStackItemSheet shared picker

| | |
|--|--|
| **Title** | `refactor(stack-edit): AlarmSchedulePicker + suppress multi-dose warning` |
| **Files** | `EditStackItemSheet.tsx`, `ko.ts` |
| **Depends on** | PR-S2 |
| **Description** | Replace free-text primary; suppress warning copy (KD-S16). |

### PR-S5 — Product detail segments + hero narrative

| | |
|--|--|
| **Title** | `feat(product-detail): consumer segments and hero narrative` |
| **Files** | **`supabase/functions/_shared/i18n/ingredient-profiles-ko.ts`** (`segments?` including optional `pregnancy_interest`), `ingredient-edu.ts`, `ProductDetailPage.tsx` (chip row + **adjacent** pregnancy disclaimer when chip present), optional `narrative.ts`, `shared/i18n/ko.ts` (`segmentDisclaimer`, `segmentPregnancyDisclaimer`, optional `segmentPregnancyChipHint`) |
| **Depends on** | — (// P0) |
| **Description** | Hierarchy A.4; **KD-S18** pregnancy chips OK + strengthened disclaimer; no community; no flag. |

### PR-S6 — (Optional) RPC narrative snapshot

| | |
|--|--|
| **Title** | `feat(catalog): optional narrative/segments on get_product_detail` |
| **Files** | migration optional columns, RPC, zod, export bundle |
| **Depends on** | PR-S5 |
| **Description** | Server denorm; S9 does **not** require this. |

### PR-S11 — Legal/counsel package for community UGC (**before ingest**) — **DEFERRED this quarter**

| | |
|--|--|
| **Title** | `docs(legal): community UGC, Reddit commercial terms checklist` |
| **Files** | `docs/legal/*`, wiki Legal, terms/privacy draft deltas |
| **Depends on** | PO reopens Part C |
| **Description** | Not scheduled this quarter. When reopened: closes gate for S8; NG2, attribution, no medical claims. **Blocks S8.** |

### PR-S7 — Community schema — **DEFERRED this quarter**

| | |
|--|--|
| **Title** | `feat(db): community intel tables + flags (no ingest)` |
| **Files** | migration (minimal columns, `topic_discussion` not `issue_discussion`), app_config seeds, Feature-Flags wiki, `app_config.md` |
| **Depends on** | PO reopens Part C |
| **Description** | **Do not merge this quarter.** Dead schema avoided while Part C deferred. |

### PR-S8 — community-ingest — **DEFERRED this quarter**

| | |
|--|--|
| **Title** | `feat(edge): community-ingest (Reddit or RSS per counsel)` |
| **Files** | `community-ingest/*`, secrets docs, cron |
| **Depends on** | Part C reopened; **PR-S11 + OQ-C1**; PR-S7 |
| **Description** | Not scheduled this quarter. When reopened: title+permalink default; no scrape. |

### PR-S9 — Linker + summaries + RPC fields — **DEFERRED this quarter**

| | |
|--|--|
| **Title** | `feat(community): link, aggregates, detail/trending RPCs` |
| **Depends on** | PR-S8 |
| **Description** | Deferred with Part C. |

### PR-S10 — Mobile community UI — **DEFERRED this quarter**

| | |
|--|--|
| **Title** | `feat(mobile): community cards (flagged)` |
| **Depends on** | PR-S9, PR-S11 |
| **Description** | Deferred with Part C. |

### PR-S12 — Observability + QA hardening (alarm track this quarter)

| | |
|--|--|
| **Title** | `chore: alarm funnels QA (+ community monitoring only if C reopened)` |
| **Files** | `funnels.ts` (if not fully in S3), ops docs, QA |
| **Depends on** | PR-S3 |
| **Description** | Soft-cap multi-item QA; rolling `:dN` cases. Community monitoring only if Part C reopened. |

### Dependency graph

```text
This quarter (locked):
  P0:  S1 → S2 → S3  → (dogfood) → S4
  P1:  S5 → S6? (optional)
  S3 → S12 (alarm observability polish)

Deferred (do not start this quarter):
  PO reopens Part C
  S11 ──blocks──► S8
  S11/S7 → S8 → S9 → S10
```

**Recommended merge sequence this quarter:** S1 → S2 → S3 → S4 → S5 → (optional S6/S12) → **stop**.  
**Do not** run S11 → S7 → S8 → S9 → S10 unless Part C is explicitly reopened.

---

*End of design document (revision after design review).*
