# Design: 제품 정보 요약/상세 이중 뷰 (Summary + Detail)

| Field | Value |
|-------|--------|
| **Title** | 제품 상세 화면 — 요약(심플) / 상세 토글 |
| **Author / Owner** | Engineering (mobile) |
| **Date** | 2026-08-05 |
| **Revised** | 2026-08-05 (design review + user OQ2 top-5 ingredients / OQ6 이슈 없음) |
| **Status** | Draft — ready for implementation after review fixes |
| **Repo** | `vita-guard` · Expo SDK 54 · FSD-lite |
| **Primary surface** | `apps/mobile/src/pages/product-detail/ProductDetailPage.tsx` |
| **Route** | `apps/mobile/app/product/[id].tsx` → `/product/:id` |
| **Related** | `docs/design-scan-rich-alarm-community.md` (Part A segments/narrative) · `entities/product/narrative.ts` · `ingredient-edu.ts` · `ConfirmProductSheet` · `widgets/trust-badge/{TrustBadges,TrustPills}` · wiki [[모바일-FSD]] · [[Legal-컴플라이언스]] · [[키-결정-KD]] |

---

## Overview

스캔·검색 직후 사용자는 **제품 식별 → “이 제품이 뭔지 빠르게 파악” → 스택 추가** 흐름을 탄다. 현재 `ProductDetailPage`는 동일 스크롤에 히어로 내러티브, 소비층 칩, thin banner, 출처 배지, Identity 메타, 용량 MetaRow 전부, 제품 유형, 원료 교육 카드, 기능성 표시, 성분 목록, Trust 배지, CTA, 면책을 **한 화면에 전부** 나열한다. 정보가 정확해도 **첫 화면 인지 부하**가 크고, 스캔 직후 가독성이 떨어진다.

본 설계는 **데이터 패치·enrichment·Confirm/Trust 계약은 그대로** 두고, **프레젠테이션 모드만 둘**로 나눈다.

1. **요약 (summary)** — 기본 권장. 짧고 계층이 분명한 심플 뷰.
2. **상세 (detail)** — 현재 화면 콘텐츠 전체(기존 필드·섹션 유지; thin-before-hero 정렬만 통일).

상단 **세그먼트 컨트롤(요약 | 상세)** 로 즉시 전환한다. 백엔드·RPC·스키마 변경 없음.

**Ship gate:** 세그먼트 라벨(요약|상세)은 **요약 body가 실제로 다른 밀도로 렌더될 때만** 노출한다 (PR-V1 sticky CTA only → PR-V2 segment + dual body). 자세한 내용은 §PR Plan.

---

## Background & Motivation

### Current state (코드 인벤토리)

`ProductDetailPage` 단일 `ScrollView` 렌더 순서 (성공 경로, 2026-08-05 기준):

| # | Block | 구현 | 비고 |
|---|--------|------|------|
| 1 | 제품명 | `p.name` | 22/700 |
| 2 | 번역 상태 칩 | `translationPending` | pending/partial |
| 3 | 원문 제품명 | `name_original` | 다를 때만 |
| 4 | 제조사/브랜드 | manufacturer \|\| brand \|\| unknown | |
| 5 | 소비층 칩 + 면책 | `SegmentChipRow` | pregnancy 인접 면책 **KD-S18** |
| 6 | Hero 내러티브 | `HeroNarrativeBlock` | `composeProductNarrative` → includes `composeDoseTimingGist` |
| 7 | Thin catalog banner | `isThin` | completeness &lt; 60 등 |
| 8 | 데이터 출처 배지 | `DataSourceBadges` | MFDS / OFF / DSLD (+ long ODbL/DSLD notes always today) |
| 9 | Identity 카드 | barcode, report_no, brand | |
| 10 | 섭취·용량 섹션 | daily / how / timing / interval / form | 전부 MetaRow (hero gist와 중복 가능) |
| 11 | 제품 유형 | `productTypes` | hero 있을 때 스킵 (KD-S19) |
| 12 | 원료 교육 카드 | `eduCards` + disclaimer | profile/glossary |
| 13 | 기능성 표시 | `functionalClaims` | attribution 등 필터 |
| 14 | 원료·성분 | full list + amounts | |
| 15 | Trust 배지 | `TrustBadges` | full rows + highlight; compact sibling = `TrustPills` (stack rows) |
| 16 | 성공 토스트 문구 | `successMsg` | **legacy / rare** — confirm success already `router.replace` stack (KD-S21) |
| 17 | CTA | add / swap | **스크롤 하단** (non-sticky) |
| 18 | 면책 short | `ko.legal.disclaimerShort` | |

**데이터:** `useProductDetail` → `getProductDetail` (TanStack Query, stale 60s; anon RPC / offline fallback 가능).  
**Enrichment:** `resolveProductDetailEnrichment` (client-only; segments + narrative + edu).  
**Auth:** Catalog surfaces (scan / search / **product detail**) are **optional login** — `useAuthGate` does **not** force login for `/product/:id`. Stack write / Confirm still needs session when APIs run. (Route file comment “auth-gated via root useAuthGate” is **stale**; fix drive-by when touching `app/product/[id].tsx`.)  
**진입:**

| Entry | Path | Today |
|-------|------|--------|
| Scan match | `ScanPage` → `router.push(/product/:id)` | full detail scroll |
| Search row | `SearchPage` → same | same |
| Trust push deep link | `vitaguard://products/:id/issues/:issueId` → `?issueId=` | full detail + highlight |
| Generic deep link | `vitaguard://products/:id` | full detail |

### Pain points

1. **Scan-first UX:** 바코드 성공 직후 사용자는 “이게 맞나?” + “용량·한 줄 요약” + “스택에 넣을까?”가 1순위인데, edu/claims/identity 전부가 위에 쌓여 CTA까지 스크롤이 길다.
2. **중복 인지:** Hero narrative가 product_type/edu + **dose gist**(`composeDoseTimingGist`)를 이미 보여도, 동일 스크롤에 full MetaRow·edu·claims가 공존한다 (상세 SoT는 맞지만 한 모드에 전부 = 장황).
3. **Trust highlight 진입**과 **스캔 진입**의 정보 우선순위가 다른데 UI 모드가 하나다.
4. **CTA가 sticky가 아님** — `ConfirmProductSheet`는 **modal sheet chrome** 안에서 sticky footer actions를 쓴다 (`/* Sticky footer actions (KD-S20) */`). 전체 화면 페이지 footer 선례는 아니나 **레이아웃 패턴**으로 재사용 가능. 상세 페이지 CTA는 스크롤 끝.

### Why now

- Part A (segments + hero) 가 상세 상단을 더 채웠다 → **심플 뷰 분리** 없이는 가독성 회귀 위험이 커짐.
- 동일 데이터로 뷰만 나누면 **스키마/RPC 리스크 0**, 모바일 PR 단독 가능.

---

## Goals & Non-Goals

### Goals

| ID | Goal |
|----|------|
| **G1** | 제품 정보 화면에 **요약 / 상세** 두 프레젠테이션 모드 |
| **G2** | 상단 컨트롤로 모드 전환; 한국어 라벨 **요약** · **상세** (visible only when bodies differ) |
| **G3** | **요약 = 가독성·심플 기본**; **상세 = 현재 전체 콘텐츠** 유지 (thin order 통일 제외) |
| **G4** | 데이터 fetch·enrichment·Confirm·Trust 계약 **단일 소스** (중복 패치 금지) |
| **G5** | 진입 경로별 기본 모드 (스캔/검색 → 요약; Trust issue deep link → 상세) |
| **G6** | 모드 전환 시 **ScrollView offset → 0**; CTA·면책·pregnancy 면책은 모드 무관 안전 |
| **G7** | i18n 키 추가 (`ko.product.viewSummary` 등); 백엔드 변경 없음 |
| **G8** | 요약에서도 **thin banner · Trust compact · 출처 short · legal short · KD-S18 disclaimers** 누락 금지 |
| **G9** | 요약 dose UI는 hero의 `composeDoseTimingGist`와 **중복하지 않음** (KD-S19 / KD-V16) |

### Non-Goals

| ID | Non-Goal |
|----|----------|
| **NG1** | 새 RPC / `get_product_detail` 스키마 변경 / 서버 narrative |
| **NG2** | 별도 라우트 `/product/:id/summary` 또는 두 페이지 스택 |
| **NG3** | 의료 점수·상호작용 판정·“추천” 카피 |
| **NG4** | 요약 전용 다른 데이터 모델 (client view-model only) |
| **NG5** | 설정 화면의 전역 “항상 상세” 토글 (v1 불필요; 세션·entry로 충분) |
| **NG6** | English UI / 다국어 패키지 분리 |
| **NG7** | ConfirmProductSheet 레이아웃 재설계 (이미 two-step) |
| **NG8** | Feature flag 필수화 (kill-switch 필요 시 후속; 기본 always-on once dual body ships) |
| **NG9** | Sticky-CTA-only as final product (Alt 5 — rejected as sole solution) |

---

## Proposed Design

### High-level

```mermaid
flowchart TB
  subgraph Entry["Entry"]
    Scan[Scan / Search]
    Push[Trust push ?issueId=]
    Link[Deep link products/:id]
  end

  subgraph Route["app/product/[id].tsx"]
    Params["id + issueId + view? + from?"]
  end

  subgraph Page["ProductDetailPage"]
    Hook["useProductDetail — once"]
    Enrich["resolveProductDetailEnrichment — once"]
    Mode["viewMode: summary | detail"]
    Seg["ProductViewSegment — 요약 | 상세"]
    Sum["ProductSummaryBody"]
    Det["ProductDetailBody — current sections"]
    CTA["Sticky footer CTA + legal + safe area"]
    Sheet["ConfirmProductSheet"]
  end

  Scan -->|"default view=summary"| Params
  Push -->|"default view=detail"| Params
  Link -->|"default view=summary"| Params
  Params --> Page
  Hook --> Enrich --> Mode
  Mode --> Seg
  Seg --> Sum
  Seg --> Det
  Sum --> CTA
  Det --> CTA
  CTA --> Sheet
```

### Mode model

```ts
/** Presentation only — not catalog domain. */
export type ProductViewMode = 'summary' | 'detail';

const VIEW_QUERY = 'view' as const; // ?view=summary|detail
/** Optional analytics only — does not affect mode resolution. */
const FROM_QUERY = 'from' as const; // ?from=scan|search|push|link
```

- Invalid / missing `view` → **entry default** (아래 §Default mode).
- User taps segment → `router.setParams({ view })` (Expo Router) so back stack / share / re-focus 유지.
- 동일 `productId` 재진입 시 URL이 있으면 URL 우선; 없으면 entry default.

### Default mode after scan vs stack/deep open

| Entry context | Default `view` | Rationale |
|---------------|----------------|-----------|
| Scan single/multi pick → product | **summary** | 스캔 직후 빠른 판별 |
| Search row tap | **summary** | 동일 탐색 의도 |
| `?issueId=` present (Trust push), no explicit `view` | **detail** | 이슈 행·highlight가 상세 `TrustBadges`에 있음 |
| Generic `vitaguard://products/:id` | **summary** | 기본 소비자 경로 |
| Explicit `?view=detail` / `?view=summary` | **그 값 (wins over issueId)** | deep link / 테스트 / 내부 링크 |
| In-session toggle only (setParams fail) | last URL or local | local fallback |

**Precedence (documented invariant):**

```
explicit view ∈ {summary, detail}  →  use it
else if issueId present            →  detail
else                               →  summary
```

**Producer invariant (Trust / issue-push / return-to):**  
**Never** attach `view=summary` on issue deep links.  
`return-to.ts` today maps `vitaguard://products/:id/issues/:issueId` → `?issueId=` only (no `view`) — **keep it that way**. Push payload authors must not add `view=summary`.

If a mistaken `?view=summary&issueId=` arrives: respect explicit view (testability), but summary may show optional one-liner (nice-to-have, not v1-blocking):

- `ko.product.issueHighlightInDetail` — “이슈 하이라이트는 상세에 있습니다” → taps switch to `view=detail`.

**권장 구현:**

```ts
function resolveInitialView(params: {
  view?: string;
  issueId?: string;
}): ProductViewMode {
  const v = params.view?.trim();
  if (v === 'summary' || v === 'detail') return v;
  if (params.issueId?.trim()) return 'detail';
  return 'summary';
}
```

Scan/Search: optional `?view=summary&from=scan|search`. Trust: `?issueId=` only (+ optional `from=push`).

스택 탭에서 제품 상세로 가는 경로가 현재 코드에 없음 → 추후 추가 시 **summary 기본** (이슈 highlight 없으면).

### Control UX: pick SegmentedControl

| Option | Pros | Cons | Decision |
|--------|------|------|----------|
| **Segmented control (요약 \| 상세)** | 2옵션 표준; 선택 상태 명확; a11y `accessibilityRole="tab"` / selected | 커스텀 스타일 약간 | **Adopt** (visible from PR-V2) |
| Tabs (underline) | 확장 시 3+ 탭 | 2개에 과함; 헤더와 충돌 | Reject |
| Toggle switch “상세 보기” | 공간 작음 | 라벨 모호 | Reject |
| Header bar button only | thrift | 발견성↓ | Reject secondary |

**Placement:** 제품명 블록 **바로 아래**, 소비층 칩 **위**.

```
[제품명]
[번역 칩 / 원문 / 제조사]     ← always (identity header)
[  요약  |  상세  ]           ← ProductViewSegment (PR-V2+)
── mode body ──
[ sticky CTA + disclaimer ]   ← PR-V1+
```

**A11y:**

- 각 버튼: `accessibilityRole="button"` + `accessibilityState={{ selected }}` (RN tablist 지원이 불완전할 수 있음).
- Labels: `ko.product.viewSummary` / `ko.product.viewDetail`.
- Hit target ≥ 44pt; 동일 너비 2칸.
- 색만으로 상태 구분 금지 — selected = tint fill + bold; unselected = border + muted.

네이티브 `@react-native-segmented-control/segmented-control` **신규 의존성 추가하지 않음**.  
page-local `ProductViewSegment.tsx` Pressable 2칸 — Confirm multi-select chip 톤.

### State: URL query + local mirror

| Approach | Deep link | Back stack | Share | Complexity |
|----------|-----------|------------|-------|------------|
| Local `useState` only | ❌ | ❌ lost on remount | ❌ | Low |
| **`?view=` + `setParams` + local** | ✅ | ✅ | ✅ | Medium — **Adopt** |
| Separate routes | ✅ | double stack noise | ✅ | High |

**Adopt:**

1. Page reads `view` / `issueId` / optional `from` via `useLocalSearchParams` (route may forward).
2. On segment press: `router.setParams({ view: next })` (keeps `id`, `issueId`, `from`).
3. Local state from `resolveInitialView`; sync when `params.view` / `issueId` change.

**Back behavior:** 모드 토글은 스택 push가 아님. 하드웨어/헤더 back → 이전 스크린 (scan/search).

### Scroll reset on mode change (KD-V14)

**Do not** rely on remounting only the mode **body** child (`key={viewMode}` on body alone). Parent `ScrollView` keeps `contentOffset`, so 요약→상세 can land mid-list.

**Required recipe (either or both; prefer both):**

```tsx
const scrollRef = useRef<ScrollView>(null);

useEffect(() => {
  scrollRef.current?.scrollTo({ y: 0, animated: false });
}, [viewMode, productId]);

// Also remount ScrollView when mode or product changes (guarantees offset 0):
<ScrollView
  ref={scrollRef}
  key={`${productId}-${viewMode}`}
  ...
>
```

- Param-only updates **must not** assume body remount resets scroll.
- No existing `scrollTo` / `setParams` pattern in `apps/mobile` today — this is the project first; keep helper local to the page.

### Persist preference?

| Option | Pros | Cons | Decision |
|--------|------|------|----------|
| None — entry + URL only | 단순; 스캔은 항상 요약 시작 | 상세 선호 유저가 매번 탭 | **v1 Adopt** |
| Session memory (module var) | 같은 세션 다음 제품도 상세 | 스캔 의도 왜곡 | Optional later |
| AsyncStorage last mode | 선호 기억 | 스캔 기본 요약과 충돌 | **Defer** |

**Rationale (v1):** 진입 맥락이 모드보다 중요. v2 설정 “제품 정보 기본 보기” 시에만 AsyncStorage (`@vita/product-view-mode`).

### Content inventory: Summary vs Detail

#### Always visible (both modes) — chrome

| Content | Notes |
|---------|--------|
| Name, translation chip, name_original, manufacturer | Identity header |
| `ProductViewSegment` | 요약 \| 상세 (**after PR-V2**) |
| Sticky CTA (add/swap) | §Sticky CTAs |
| `ko.legal.disclaimerShort` | Under CTA |
| `ConfirmProductSheet` | Unchanged |
| Loading / error / notFound | Unchanged full-screen |

#### Summary body (`ProductSummaryBody`)

목적: **빠르게 스캔 가능** (많은 제품에서 5–15초; pregnancy/thin 제품은 면책·배너로 **더 길 수 있음** — 허용, 면책 축소 금지).

**KD-V16 — Dose vs hero (Option A, recommended):**

| Condition | Summary dose UI |
|-----------|-----------------|
| `narrative != null` | Show **hero only** for dose/type gist (already embeds `composeDoseTimingGist` in `summary_ko`). **Do not** add structured MetaRows for dose/timing. Optional **form chip** only if form is not already reflected in hero lines. |
| `narrative == null` | Show structured **dose fallback**: up to 2 MetaRows (1일 섭취량 · 섭취 시점; else `how_to_take`), **or** a single text line built by calling **`composeDoseTimingGist(product)`** from `entities/product/narrative.ts` — **no parallel `DoseGist` logic**. |
| No dose fields at all | One muted empty line (`ko.confirm.notAvailable` / existing empty copy). |

**Do not invent** a separate `DoseGist.tsx` that re-implements gist rules. If a thin presentational wrapper is needed, it only **calls** `composeDoseTimingGist` / MetaRow with props.

| Include | Source | Presentation |
|---------|--------|----------------|
| Thin banner | `isThin` | **Full**, **before** hero (KD-V17) |
| Consumer segments | `segments` | Chip row + **all disclaimers** (pregnancy KD-S18) — **never shrink** |
| Hero narrative | `narrative` | Full hero when present |
| Dose fallback | product fields / `composeDoseTimingGist` | **Only if `!narrative`** (KD-V16) |
| Form chip | `form` | If useful and not already in hero |
| Top ingredients | `ingredients` | First **5** by list order (not primary-only filter); “외 N개 · 상세에서 보기” when `length > 5` → `view=detail` |
| Claims teaser | `functionalClaims` | First **1–2** texts; 0 → overseas/empty one-liner |
| Trust compact | issues | **`TrustPills`** (+ optional open-detail row) — §Trust |
| Source compact | sources/claims | `DataSourceBadges variant="compact"` — §Sources |
| Issue highlight hint | `issueId` + summary | Optional one-liner (nice-to-have) |
| “상세 정보 보기” | — | Secondary text control → `view=detail` |

**Suggested vertical order (summary):**

1. Thin banner (if any)  
2. SegmentChipRow (+ disclaimers)  
3. Hero **or** dose fallback  
4. **TrustPills** (+ open detail if confirmed) — early for safety visibility  
5. Sources compact  
6. Ingredients teaser  
7. Claims teaser  
8. “상세 정보 보기”

**Summary deliberately omits:**

- Full Identity card (barcode / report_no) — Confirm step 1 + header name/mfr (KD7).
- Full dose MetaRow set when hero present (KD-V16).
- productTypes section when hero present (KD-S19).
- Full edu cards, full claims+sources lines, full ingredient amounts.
- Full Trust issue rows / highlight (detail only).
- Long ODbL / DSLD paragraphs (`variant="full"` only).

#### Detail body (`ProductDetailBody`)

**Current page content** with one intentional order fix (KD-V17):

1. Thin banner *(moved before hero — **both modes**; small detail parity tweak)*  
2. SegmentChipRow  
3. HeroNarrativeBlock  
4. `DataSourceBadges variant="full"`  
5. IdentityCard  
6. doseTiming Section (all MetaRows — SoT for label-like fields)  
7. productTypes (if !narrative)  
8. eduCards Section  
9. claims Section  
10. ingredients Section  
11. TrustBadges (full + `highlightIssueId`)  
12. `successMsg` if any — **legacy / rare** if stack navigation fails after confirm (KD-S21); do not design layout around it  

Chrome holds segment control; no body duplicate.

### Trust badges, thin banner, sources

#### Thin banner (KD-V17)

- **Both modes, thin before hero** — unify order so mode switch does not “jump” thin vs hero.
- Copy unchanged. Must ship in summary (High if omitted).

#### Source attribution — `DataSourceBadges` contract

Today the helper always appends long `odblNote` paragraphs for OFF/DSLD. Extract to shared section component with:

```ts
type DataSourceBadgesProps = {
  sources: DataSource[];
  claims: ProductClaim[];
  palette: (typeof Colors)['light'];
  /** compact = chips only; full = chips + ODbL/DSLD long notes (current behavior) */
  variant?: 'compact' | 'full'; // default 'full' for detail parity
};
```

| Mode | Call |
|------|------|
| Summary | `<DataSourceBadges variant="compact" … />` — short labels only (`sourceOpenFoodFactsShort` already includes “· ODbL”) |
| Detail | `<DataSourceBadges variant="full" … />` — current long notes |

Single component; no parallel badge implementation.

**OQ1:** Counsel-facing only; **non-blocking for merge**. In-app short badge already attributes ODbL; full URL string stays in detail.

#### Trust — reuse `TrustPills` (not a third presentation)

| Mode | UI |
|------|-----|
| Summary | Existing **`widgets/trust-badge/TrustPills`** (`confirmed` / `possible` chips, KD25/KD31). Optional page wrapper: if `confirmed.length > 0`, under pills a Pressable `ko.product.summaryOpenDetail` / `ko.trust.openDetail` → `view=detail`. **When no issues (resolved OQ6):** always show a muted one-liner — `ko.product.summaryTrustNone` (**이슈 없음**) or reuse `ko.trust.noneActive` if copy matches; do **not** omit Trust entirely (KD31 “we checked” signal). |
| Detail | Existing full **`TrustBadges`** + `highlightIssueId`. |

**Do not** add `CompactTrustStrip.tsx` as a third tier-copy source. If richer strip (first issue title) is needed later, extend `TrustPills` props under `widgets/trust-badge/` and keep copy in `ko.trust.*`.

**When `highlightIssueId` set:** default **detail**. User may switch to summary (pills only, no row highlight) — acceptable.

### Sticky CTAs

**Today:** CTA last in `ScrollView`.

**Proposed (full-screen page footer — first production `useSafeAreaInsets` in `apps/mobile/src` is fine; dep already in package.json):**

```tsx
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// ...
const insets = useSafeAreaInsets();

<View style={{ flex: 1 }}>
  <ScrollView ref={scrollRef} key={`${productId}-${viewMode}`} …>
    {/* header + optional segment + mode body */}
    {/* successMsg: legacy only */}
  </ScrollView>
  <View style={[footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
    <Pressable /* add / swap */ />
    <Text>{ko.legal.disclaimerShort}</Text>
  </View>
  <ConfirmProductSheet … />
</View>
```

- **KD-S20** is layout **precedent** (sticky actions outside scroll) but implemented as **modal sheet chrome** with fixed `paddingBottom: 28` — page footer must use **safe-area insets** (home indicator).
- Footer identical across modes.
- ScrollView `contentContainerStyle.paddingBottom` ≥ footer height.
- QA: home-indicator devices + large Dynamic Type.

### Component structure (no fetch duplication)

```
pages/product-detail/
  ProductDetailPage.tsx          # orchestration: query, mode, chrome, sticky CTA, sheet, scroll reset
  ProductViewSegment.tsx         # 요약|상세 (ship with dual body)
  ProductSummaryBody.tsx
  ProductDetailBody.tsx
  sections/                      # extract from monolith
    SegmentChipRow.tsx
    HeroNarrativeBlock.tsx
    IdentityCard.tsx
    DataSourceBadges.tsx         # variant: compact | full
    Section.tsx / MetaRow.tsx
  index.ts

widgets/trust-badge/
  TrustPills.tsx                 # REUSE in summary (optional small prop extension)
  TrustBadges.tsx                # detail only

features/product-detail/
  use-product-detail.ts          # unchanged
  resolve-view-mode.ts           # pure resolveInitialView / parseViewParam

scripts/
  test-product-view-mode.ts      # PR-V1: array params, issueId, invalid view (repo pattern)

entities/product/narrative.ts    # composeDoseTimingGist — reuse, no fork
shared/i18n/ko.ts
app/product/[id].tsx             # view (+ optional from); fix stale auth-gate comment
```

**Removed from earlier draft:** `DoseGist.tsx`, `CompactTrustStrip.tsx` as parallel systems.

**Data flow:** one `useProductDetail` → one enrichment → props into Summary/Detail bodies.

### Sequence: scan → summary → detail → confirm

```mermaid
sequenceDiagram
  actor U as User
  participant Scan as ScanPage
  participant PD as ProductDetailPage
  participant Seg as ViewSegment
  participant C as ConfirmProductSheet
  participant St as Stack tab

  U->>Scan: barcode match
  Scan->>PD: push /product/id?view=summary&from=scan
  PD-->>U: Summary (thin, segments, hero, TrustPills, short sources)
  U->>Seg: 상세
  Seg->>PD: setParams view=detail
  PD->>PD: scrollTo y=0
  PD-->>U: Full sections
  U->>PD: 내 스택에 추가
  PD->>C: open sheet
  C->>St: replace stack?toast=
```

### Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Summary hides barcode/report_no → wrong product | Med | Confirm step 1 identity; header name/mfr; scan matched barcode |
| Pregnancy chip without disclaimer in summary | **High** | Shared SegmentChipRow; QA both modes |
| Trust highlight missed | Med | `issueId` → default detail; producers never send `view=summary` with issue |
| Hero + MetaRow dose double in summary | **High** | KD-V16 Option A |
| Mid-scroll after mode toggle | Med | scrollRef + ScrollView `key` (KD-V14) |
| ODbL incomplete on summary | Low | short badge (existing copy); full in detail; OQ1 non-blocking |
| Sticky footer covers content / home indicator | Low | paddingBottom + `useSafeAreaInsets` |
| Misleading 요약\|상세 with identical bodies | **High** | Ship gate: no visible segment until PR-V2 dual body |
| File split regressions | Low | detail parity checklist |
| `successMsg` layout focus | None | legacy / rare (KD-S21) |

---

## API / Interface Changes

### Client-only

```ts
// features/product-detail/resolve-view-mode.ts
export type ProductViewMode = 'summary' | 'detail';

export type ProductViewFrom =
  | 'scan'
  | 'search'
  | 'push'
  | 'link'
  | 'unknown';

export function resolveInitialView(input: {
  view?: string | string[] | null;
  issueId?: string | string[] | null;
}): ProductViewMode {
  const view = Array.isArray(input.view) ? input.view[0] : input.view;
  const issueId = Array.isArray(input.issueId) ? input.issueId[0] : input.issueId;
  if (view === 'summary' || view === 'detail') return view;
  if (typeof issueId === 'string' && issueId.trim()) return 'detail';
  return 'summary';
}

export function parseViewParam(raw: unknown): ProductViewMode | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === 'summary' || v === 'detail') return v;
  return null;
}

export function parseFromParam(raw: unknown): ProductViewFrom {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === 'scan' || v === 'search' || v === 'push' || v === 'link') return v;
  return 'unknown';
}
```

### DataSourceBadges

```ts
variant?: 'compact' | 'full'; // default 'full'
```

### TrustPills (optional extension only)

```ts
// Optional — only if summary needs footer link without page wrapper:
// showNoneLine?: boolean; // when empty, render muted none line (OQ6 resolved: required on summary)
```

**Summary empty Trust (OQ6):** page composes muted **이슈 없음** when both arrays empty (even if `TrustPills` returns null). Prefer page-level composition unless `showNoneLine` is added to the widget.

### Route params (additive)

```ts
useLocalSearchParams<{
  id: string | string[];
  issueId?: string | string[];
  view?: string | string[];   // 'summary' | 'detail'
  from?: string | string[];   // analytics: scan|search|push|link
}>();
```

Drive-by: update route comment from “auth-gated” → “catalog product detail (login optional; useAuthGate restores returnTo after OTP only).”

### Navigation call sites

```ts
// ScanPage
router.push(`/product/${id}?view=summary&from=scan` as Href);
// SearchPage
router.push(`/product/${id}?view=summary&from=search` as Href);
// Trust return-to — unchanged: ?issueId= only (never view=summary)
```

### Tests (repo practice)

`apps/mobile` has **no** Jest/Vitest — pure logic tests live under `scripts/` (`tsx test-*.ts`).

**PR-V1 must add** `scripts/test-product-view-mode.ts` covering:

- `view=summary|detail` wins over `issueId`
- missing view + issueId → detail
- missing both → summary
- Expo Router array params (`string[]`)
- invalid view ignored
- `parseFromParam` unknown fallback

### No backend / RPC / zod schema changes

`productDetailSchema`, `getProductDetail`, offline bundle — **unchanged**.

---

## Data Model Changes

**None** (DB, Edge, catalog). Client presentation types only. No migration.

---

## i18n keys

Add under `ko.product` in `apps/mobile/src/shared/i18n/ko.ts`:

```ts
viewSummary: '요약',
viewDetail: '상세',
viewSegmentA11y: '제품 정보 보기 방식',
summaryIngredientsMore: (n: number) => `외 ${n}개 · 상세에서 보기`,
summaryClaimsMore: (n: number) => `기능성 표시 ${n}건 · 상세에서 보기`,
summaryOpenDetail: '상세 정보 보기',
/** OQ6 resolved: muted one-liner when no Trust issues on summary */
summaryTrustNone: '이슈 없음',
/** Optional when issueId present while on summary */
issueHighlightInDetail: '이슈 하이라이트는 상세에 있습니다',
```

Prefer existing `ko.trust.*` for pills (confirmed/possible). Empty summary uses `summaryTrustNone` (**이슈 없음**) per OQ6; may alias `ko.trust.noneActive` only if product copy owners accept longer wording.

Reuse: `thinCatalog*`, `segment*`, `disclaimerShort`, `addToStack`, `swapToStack`, source short labels (`sourceOpenFoodFactsShort` already “Open Food Facts · ODbL”).

---

## Alternatives Considered

### Alt 1 — Accordion / “더 보기” only

- **Pros:** One mode.  
- **Cons:** Still long; open-state bikeshedding; weak two-density IA.  
- **Reject** as sole solution.

### Alt 2 — Separate routes

- **Pros:** Pure deep links.  
- **Cons:** Stack noise; fetch/cache duplication risk.  
- **Reject.**

### Alt 3 — Bottom sheet for “상세”

- **Pros:** Summary primary.  
- **Cons:** Sheet height vs Trust lists; stacking with Confirm; issue deep link awkward.  
- **Reject** for v1.

### Alt 4 — Segmented control + URL (this design)

- **Pros:** Clear IA; shareable mode; single fetch; detail parity.  
- **Cons:** Medium page refactor.  
- **Adopt.**

### Alt 5 — Sticky CTA + thin-before-hero only (no dual mode)

- **How:** Keep single long page; pin add/swap; move thin above hero.  
- **Pros:** Smallest diff; fixes pain #4 and part of #1 (reach CTA).  
- **Cons:** Does **not** fix Part A density (edu + claims + identity + full MetaRows still compete with hero). Scan-first “5–15s read” remains poor for rich catalog products.  
- **Reject as sole solution** — still ship sticky CTA + thin-before-hero **as part of** dual-mode work (KD-V1). Reinforces that dual mode is not the only lever, but the density lever.

---

## Security & Privacy Considerations

| Topic | Notes |
|-------|--------|
| Auth | **Unchanged — catalog product view remains optional login** (`useAuthGate` does not block `/product/:id`). Confirm / stack write still requires a real session when those APIs run. Deep links use `returnTo` **only** when the user enters auth flows (e.g. Trust push while logged out → login → restore), not to gate the product screen itself. |
| Data exposure | Summary shows subset of already-fetched catalog fields; no new PII |
| Medical / legal | KD13; no invented claims; pregnancy **KD-S18** whenever chip shown |
| Trust | KD25/KD31; reuse TrustPills copy — no Possible→Confirmed escalation |
| Attribution | OFF short badge in summary; full notes in detail (`variant`); OQ1 non-blocking |
| Deep link | `view` / `from` non-sensitive; enum-sanitize only |

Threat model: no new network surface; XSS N/A (RN Text).

---

## Observability

| Event | When | Fields |
|-------|------|--------|
| `product_view_mode_impression` | focus with data | `mode`, `from` (`scan\|search\|push\|link\|unknown`), `hasIssueId` |
| `product_view_mode_toggle` | user switches | `fromMode`, `toMode` |
| CTA / add funnel | existing | include `mode` if easy |

**Entry signal:** optional query `?from=scan|search|push|link` set at call sites (PR-V3). If absent: `from=unknown` unless `issueId` → treat entry as `push` for analytics only (mode still from resolveInitialView). **Do not** use nav history heuristics.

Events **not blocking** for dual-body ship; PR-V3 optional.

**Success metrics (dogfood — soft):**

- Observe % of scan→product sessions that open Confirm without ever selecting 상세 (no hard ≥40% target; pregnancy/thin products will skew longer).
- Toggle rate summary→detail (very high ⇒ summary too thin or disclaimers dominate — expected for pregnancy).

Sentry: `setParams` failures → local state fallback.

---

## Rollout Plan

1. **Ship unit:** PR-V1 (sticky + plumbing, **no** visible segment) + PR-V2 (segment + dual body) before external dogfood that cares about 요약 label. Merging V1 alone to TestFlight is OK if segment is hidden.
2. No feature flag required for final dual mode; optional later `ff_product_summary_view` kill-switch.
3. Staged: internal → TestFlight → store.
4. Rollback: revert mobile PRs; no migration.
5. **QA phone checklist:**
   - Scan → summary; sticky CTA visible without scroll on mid-size phone + home indicator.
   - Search → summary.
   - Push `issueId` → detail + highlight; **no** `view=summary` on push URLs.
   - Toggle both ways; **scroll resets to top**.
   - Pregnancy product: full KD-S18 disclaimers in **both**; accept denser summary.
   - Thin product: banner **before** hero in **both**.
   - OFF: compact short badge summary; long note detail.
   - Hero present: **no** duplicate dose MetaRows in summary.
   - `narrative == null`: dose fallback via `composeDoseTimingGist` or MetaRows.
   - Swap CTA label both modes.
   - Confirm from summary without visiting detail.
   - Large Dynamic Type + sticky footer.

---

## Open Questions

| ID | Question | Resolution / suggestion | Blocks merge? | Status |
|----|----------|-------------------------|---------------|--------|
| **OQ1** | ODbL full attribution required on summary always? | Counsel; default short badge (`sourceOpenFoodFactsShort` already · ODbL) + detail full | **No** | Open (non-blocking) |
| **OQ2** | Summary top ingredients count / filter? | **Top 5 by list order** (not primary-only ∪ top3) | No | **Resolved** |
| **OQ3** | Sticky CTA fallback if small-device QA fails? | Prefer sticky; fall back to scroll CTA only if broken | No | Open (non-blocking) |
| **OQ4** | Analytics in V3 vs later? | Optional in V3 | No | Open (non-blocking) |
| **OQ5** | `?view=` vs `?mode=`? | `view` | No | Open (non-blocking) |
| **OQ6** | Summary none-issue line vs null TrustPills? | **Muted one-liner `이슈 없음`** (`ko.product.summaryTrustNone`) when no issues | No | **Resolved** |

**User resolved 2026-08-05:** OQ6 → muted **이슈 없음** one-liner when no Trust issues (recommended option). OQ2 → show **top 5** ingredients in summary (not primary∪top3).

---

## References

- Code: `apps/mobile/src/pages/product-detail/ProductDetailPage.tsx`
- Route: `apps/mobile/app/product/[id].tsx` (stale auth comment)
- Auth: `apps/mobile/src/features/auth/use-auth-gate.ts` (optional login for catalog)
- Hook: `apps/mobile/src/features/product-detail/use-product-detail.ts`
- Enrichment: `entities/product/ingredient-edu.ts`, `narrative.ts` (`composeDoseTimingGist`, `composeProductNarrative`)
- Trust: `widgets/trust-badge/TrustBadges.tsx`, **`TrustPills.tsx`**
- i18n: `apps/mobile/src/shared/i18n/ko.ts`
- Prior design: `docs/design-scan-rich-alarm-community.md` Part A (KD-S18/S19), Confirm KD-S20, nav KD-S21
- Confirm: `features/product-confirm/ConfirmProductSheet.tsx`
- Deep links: `shared/lib/return-to.ts`, wiki [[모바일-FSD]]
- Legal: KD13, KD25, KD31 · `docs/legal/medical-disclaimer.md`
- Scripts tests pattern: `scripts/test-adapters.ts`, `scripts/test-catalog-schedule-defaults.ts`

---

## Key Decisions

| ID | Decision | Choice | Rationale |
|----|----------|--------|-----------|
| **KD-V1** | Dual presentation | **요약 + 상세** on same route | Single fetch; clear IA; Alt 5 alone insufficient for density |
| **KD-V2** | Control | **Segmented control** **요약 \| 상세** | 2-state clarity + a11y; visible only with dual body |
| **KD-V3** | Default mode | **summary** scan/search/generic; **detail** when `issueId` and no explicit `view` | Entry-intent; Trust highlight needs full TrustBadges |
| **KD-V4** | State | **`?view=`** + `setParams` + local | Deep link without mode stack frames |
| **KD-V5** | Preference persistence | **None in v1** | Avoid fighting scan-default-summary |
| **KD-V6** | Detail content | Current page = detail (+ thin-before-hero) | No silent field loss |
| **KD-V7** | Summary must include | Thin (before hero), segments+disclaimers, hero **or** dose fallback, TrustPills, short sources, sticky CTA, legal short | Safety / legal / trust |
| **KD-V8** | Summary omits | Full identity, full edu/claims/ingredients, long ODbL, dose MetaRows when hero present | Scannability + KD-V16 |
| **KD-V9** | CTA | **Sticky page footer** both modes + **`useSafeAreaInsets`** | KD-S20 pattern; first page safe-area use OK |
| **KD-V10** | Data / API | **No RPC/schema change** | Presentation-only |
| **KD-V11** | Component split | Page chrome + SummaryBody + DetailBody + sections; **reuse TrustPills** | No dual fetch; no third Trust UI |
| **KD-V12** | Dependencies | **No** native segmented-control module | Pressable custom |
| **KD-V13** | i18n | 요약/상세 + summary helpers in `ko.product`; trust via `ko.trust` | KD14 |
| **KD-V14** | Mode change scroll | **`scrollTo({y:0})` + `key={\`${productId}-${viewMode}\`}` on ScrollView** | Body-only key is insufficient |
| **KD-V15** | Confirm / stack write | **Unchanged** | KD7 |
| **KD-V16** | Summary dose vs hero | **Option A:** hero embeds gist → no MetaRow dose; if `!narrative` use `composeDoseTimingGist` / ≤2 MetaRows | KD-S19 anti-duplication |
| **KD-V17** | Thin banner order | **Thin before hero in both modes** | Safety + mode-switch stability |
| **KD-V18** | DataSource API | **`variant: 'compact' \| 'full'`** on one component | No parallel badges |
| **KD-V19** | Trust compact | **Reuse `TrustPills`**; detail keeps `TrustBadges`; **empty → muted `이슈 없음`** (OQ6) | KD25/KD31; always signal “checked” on summary |
| **KD-V24** | Summary ingredients teaser | **First 5** by catalog list order; “외 N개” if more (OQ2) | Scannable list; no primary-only filter |
| **KD-V20** | PR ship gate | **V1: sticky + plumbing, segment hidden; V2: segment + dual body** | Never ship 요약\|상세 with identical bodies |
| **KD-V21** | Issue deep links | Producers **never** set `view=summary` with `issueId` | Protect highlight path |
| **KD-V22** | Auth posture | Product detail = **optional login** (document accurately) | Matches `useAuthGate` |
| **KD-V23** | Pure tests | `scripts/test-product-view-mode.ts` in PR-V1 | Repo has no mobile Jest |

---

## PR Plan

Ordered. Lint/typecheck green per PR. **User-visible dual mode ships only after V2.**

### PR-V1 — Sticky CTA + view-mode plumbing (segment **hidden**)

| Field | Value |
|-------|--------|
| **Title** | `feat(mobile): product detail sticky CTA + view mode plumbing` |
| **Depends on** | — |
| **Ship gate** | **May merge alone.** Do **not** show 요약\|상세 segment. Body remains full current content (plus sticky footer). |
| **Files** | `app/product/[id].tsx` (`view`/`from` params; **fix auth-gate comment**); `features/product-detail/resolve-view-mode.ts` + `index.ts`; `pages/product-detail/ProductDetailPage.tsx` (sticky footer + `useSafeAreaInsets`, resolve mode state, `setParams` ready, scroll ref + key wiring); `shared/i18n/ko.ts` (view keys can land early); **`scripts/test-product-view-mode.ts`** |
| **Description** | Extract sticky CTA from scroll; safe-area footer; pure `resolveInitialView` with script tests; mode state tracked but UI segment not rendered. Optionally apply thin-before-hero early (or defer to V2a). |
| **Out of scope** | Visible segment; SummaryBody IA |

### PR-V2a — Extract DetailBody + shared sections (parity)

| Field | Value |
|-------|--------|
| **Title** | `refactor(mobile): extract ProductDetailBody sections` |
| **Depends on** | PR-V1 |
| **Ship gate** | Behavior parity with pre-change detail (plus sticky + optional thin order). No summary IA yet. |
| **Files** | `ProductDetailBody.tsx`; `sections/*` (SegmentChipRow, Hero, Identity, DataSourceBadges with **`variant` default full**, Section, MetaRow); wire page → DetailBody only |
| **Description** | File split without IA change. Add `variant` prop (default `full` = current). Easier review than one giant V2. |
| **Estimate** | ~0.5–1d |

### PR-V2b — Summary body + visible segment

| Field | Value |
|-------|--------|
| **Title** | `feat(mobile): product summary view + 요약/상세 segment` |
| **Depends on** | PR-V2a (or combined V2 if owner prefers single PR) |
| **Ship gate** | **First release where segment is visible.** Summary must differ from detail per inventory. |
| **Files** | `ProductSummaryBody.tsx`; `ProductViewSegment.tsx`; page wire mode → body; `DataSourceBadges variant="compact"`; summary uses **`TrustPills`**; `ko.ts` summary strings; thin-before-hero if not in V2a |
| **Description** | KD-V16 dose/hero rule; TrustPills; compact sources; ingredients/claims teasers; scroll reset verified on toggle. |
| **Test / QA** | Full phone checklist; pregnancy / thin / OFF / narrative-null fixtures |
| **Estimate** | ~1–1.5d (with V2a total **1.5–2.5d**) |

*If stacking: treat V2a+V2b as one ship unit for external release; both may merge to main sequentially.*

### PR-V3 — Entry `from` + optional analytics

| Field | Value |
|-------|--------|
| **Title** | `chore(mobile): product view from=scan\|search + funnel events` |
| **Depends on** | PR-V2b |
| **Files** | `ScanPage.tsx`, `SearchPage.tsx` (`?view=summary&from=…`); observability events; `docs/qa-phone-e2e.md` optional |
| **Description** | Explicit entry signal; never add `view=summary` on issue push paths. `entry=unknown` unless `from`/`issueId`. |
| **Estimate** | ~0.25d |

### PR-V4 (optional / defer) — Preference + flag

| Field | Value |
|-------|--------|
| **Title** | `feat(mobile): optional product view preference / kill-switch` |
| **Depends on** | PR-V2b |
| **Description** | Only if dogfood demands. Entry default still wins when no preference. |

**Suggested merge order:** V1 → V2a → V2b → V3. V4 on demand.

**Estimate (revised):** V1 ~0.5–1d · V2a+V2b **1.5–2.5d** · V3 ~0.25d.

---

## Revision Summary

| Date | Change |
|------|--------|
| 2026-08-05 | Initial draft |
| 2026-08-05 | Design review: fixed auth posture (optional login); KD-V16 dose/hero Option A + `composeDoseTimingGist` reuse; scroll reset via scrollTo + ScrollView key; TrustPills reuse; DataSourceBadges `variant`; PR-V1 segment-hidden ship gate + V2a/V2b split; `from` analytics; issue deep-link producer invariant; thin-before-hero unified; scripts test task; Alt 5 sticky-only; successMsg legacy; OQ1 non-blocking; KD-V16–V23 |
| 2026-08-05 | User resolved OQ6 (muted **이슈 없음** when no Trust issues) and OQ2 (summary ingredients **top 5**); KD-V19/V24 + i18n `summaryTrustNone` |
