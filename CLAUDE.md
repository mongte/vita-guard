# CLAUDE.md — 프로젝트 가이드

## 지식 위키 (중요) — LLM Wiki + Graphify
- `vita-guard-doc/` 폴더가 이 프로젝트의 지식 단일 출처(Single Source of Truth)입니다.
- 지식 지도는 Graphify가 생성/유지합니다. 결과물은 `graphify-out/`에 있습니다.

### 질문에 답하기 전 (토큰 절약)
1. `graphify-out/GRAPH_REPORT.md`(요약)를 먼저 읽는다.
2. 더 깊은 탐색은 `graphify query "<질문>"` 또는 `graphify-out/graph.json`을 사용한다.
3. 원본 파일 전체를 매번 grep/read 하지 않는다. 그래프로 먼저 탐색한다.

### 그래프가 아직 없을 때
- `vita-guard-doc/wiki/인덱스 (MOC).md`를 시작점으로, 위키링크를 따라 관련 노트만 읽는다.

## 운영 (Graphify)
- 최초 풀 시맨틱 빌드: `graphify ./vita-guard-doc --obsidian` (문서 LLM 추출 → `GEMINI_API_KEY` 등 필요)
- 현재 그래프는 wiki `[[wikilink]]` 기반 **구조 추출**(EXTRACTED 100%) + `graphify cluster-only --no-label`
- 자료 갱신 후: wiki 노트 수정 → 구조 그래프 재생성 또는 API 키 있으면 `graphify ./vita-guard-doc --update`
- 자동 작동: `graphify claude install` (선택)

## 작업 원칙
- 위키에 없는 사실은 추측하지 말고, 사용자에게 확인하거나 `status: review`로 추가합니다.

## 카탈로그 · 외부 API
- Cascade: offline JSON → `match_products` → Edge `catalog-resolve` (MFDS C005 → Open Food Facts → NIH DSLD)
- Skills: `.claude/skills/foodsafetykorea-api/`, `openfoodfacts-api/`, `nih-dsld-api/` — 호출·매핑 전 해당 SKILL 읽기
- API 키는 서버(Edge/scripts)만 — 모바일에 MFDS/DSLD 키 넣지 않음
- DSLD: 기본 키 불필요 · **1,000 req/h/IP** (data.gov 키 시 10k/h) · 초과 시 ~1h block · UPC digits `q=` miss 흔함 → 이름/브랜드 search 후 `upcSku` digits 매칭
- DSLD structure/function 문구 ≠ 식약처 기능성 (`source_system: nih_dsld`)
- 설계: `docs/design-catalog-resolve-cascade.md` · 위키 `[[카탈로그-resolve-cascade]]`

## Role agents (Phase 1)

Vita Guard role-based multi-agent scaffold. **Wiki-first** (above) before bulk code.
Design SoT: `docs/design-vita-guard-role-agents.md`. Post-merge smoke: `docs/ops/agent-skills-smoke.md`.

### Skills (6)

| role_id | Skill | Kind | Primary scope |
|---------|-------|------|----------------|
| `orchestrator` | `.claude/skills/vita-orchestrator/` | **Parent only** (+ PM breakdown) | Task cards, spawn depth-1 leaves, gates, merge handoffs |
| `mobile` | `.claude/skills/vita-mobile/` | implementer | `apps/mobile/**` minus exclusive carve-outs |
| `supabase` | `.claude/skills/vita-supabase/` | implementer | migrations, RLS/RPC host, shared Edge shell, account-delete |
| `catalog` | `.claude/skills/vita-catalog/` | implementer | catalog-resolve/sync, catalog adapters, i18n, offline bundle |
| `trust` | `.claude/skills/vita-trust/` | implementer | issues-sync/issue-push, trust adapters, badge/push-register |
| `habits` | `.claude/skills/vita-habits/` | implementer | dose-alarms, check-in, alarms widget (+ alarm hooks in stack-today per task) |

Shared protocol (not a slash skill): `.claude/skills/_shared/` — wiki-first, hard-constraints, handoff schema, review Status grammar, role-catalog, gates.

Gates (checklists, not Phase-1 skills): G-SEC, G-TRUST, G-LEGAL, G-QA, G-DOCS → `.claude/skills/_shared/gates/`.

### Spawn / harness rules

- **Depth limit 1:** only the **parent (main) session** may spawn subagents / Task leaves.
- **`vita-orchestrator` is parent-session-only** — never run as a nested leaf expected to fan out.
- Leaves **must not** call `spawn_subagent` or re-orchestrate.
- Grok `spawn_subagent` has **no `persona` parameter**. Phase 1 prepends skill/gate text in `prompt`.
- Domain implement + gate **write** (`review_file`): `general-purpose`. Pre-gate research only: `explore` (no file edits).
- Templates: `.grok/prompts/parent-spawn-domain.md`, `.grok/prompts/parent-spawn-gate.md`.
- Grok pointer: `.grok/AGENTS.md`.

### Aliases (prompt convention only)

Harness does **not** natively resolve `@trust` etc. Parent/human expands to skill paths.

| Alias | Resolves to |
|-------|-------------|
| `@mobile`, `@expo`, `@fsd` | mobile / vita-mobile |
| `@backend`, `@supabase`, `@rls` | supabase / vita-supabase |
| `@catalog`, `@mfds`, `@dsld`, `@off` | catalog / vita-catalog |
| `@trust`, `@issues`, `@push` | trust / vita-trust |
| `@habits`, `@alarms`, `@checkin` | habits / vita-habits |
| `@tl`, `@orchestrator` | orchestrator (parent only) |
| `@sec`, `@legal`, `@qa`, `@docs` | gates g-sec / g-legal / g-qa / g-docs |

Path ownership matrix: `.claude/skills/_shared/role-catalog.md`.
