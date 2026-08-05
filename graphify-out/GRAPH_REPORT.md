# Graph Report - .  (2026-08-04)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- Note (2026-08-05): `raw/docs/design.md` retired; content in wiki `설계-대안-OQ` / `PR-계획-이력`.
- 42 nodes · 113 edges · 5 communities
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `92ed6e73`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]

## God Nodes (most connected - your core abstractions)
1. `인덱스 (MOC)` - 24 edges
2. `Legal-컴플라이언스` - 14 edges
3. `카탈로그-매칭` - 11 edges
4. `Trust-Watch` - 10 edges
5. `Ops-부트스트랩` - 9 edges
6. `Ops-푸시-EAS` - 9 edges
7. `아키텍처-개요` - 9 edges
8. `Feature-Flags` - 8 edges
9. `Phase0-MFDS` - 8 edges
10. `보안-RLS` - 8 edges

## Surprising Connections (you probably didn't know these)
- `카탈로그-매칭` --references--> `raw:raw/docs/perf-baseline.md`  [EXTRACTED]
  wiki/카탈로그-매칭.md → raw/docs/perf-baseline.md
- `Feature-Flags` --references--> `raw:raw/docs/ops/app_config.md`  [EXTRACTED]
  wiki/Feature-Flags.md → raw/docs/ops/app_config.md
- `Legal-컴플라이언스` --references--> `raw:raw/docs/legal/README.md`  [EXTRACTED]
  wiki/Legal-컴플라이언스.md → raw/docs/legal/README.md
- `Legal-컴플라이언스` --references--> `raw:raw/README.md`  [EXTRACTED]
  wiki/Legal-컴플라이언스.md → raw/README.md
- `Legal-컴플라이언스` --references--> `raw:raw/docs/legal/consent-matrix.md`  [EXTRACTED]
  wiki/Legal-컴플라이언스.md → raw/docs/legal/consent-matrix.md

## Import Cycles
- None detected.

## Communities (5 total, 0 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.22
Nodes (10): raw:raw/docs/legal/consent-matrix.md, raw:raw/docs/legal/kr-compliance-checklist.md, raw:raw/docs/legal/medical-disclaimer.md, raw:raw/docs/phase0-counsel-checklist.md, raw:raw/docs/phase0-mfds-audit.md, raw:raw/docs/legal/privacy.md, raw:raw/docs/legal/privacy-labels.md, raw:raw/docs/legal/terms.md (+2 more)

### Community 1 - "Community 1"
Cohesion: 0.33
Nodes (10): raw:raw/docs/ops/eas-push.md, raw:raw/docs/perf-baseline.md, raw:raw/docs/qa-local-alarms.md, raw:raw/docs/qa-push.md, Edge-Functions, Ops-푸시-EAS, QA-체크리스트, Trust-Watch (+2 more)

### Community 2 - "Community 2"
Cohesion: 0.42
Nodes (9): raw:raw/docs/ops/app_config.md, Feature-Flags, RPC-API, 인증-Auth, 모바일-FSD, 보안-RLS, 카탈로그-매칭, 스키마-카탈로그 (+1 more)

### Community 3 - "Community 3"
Cohesion: 0.54
Nodes (9+): raw:raw/README.md, 키-결정-KD, 인덱스 (MOC), 제품-개요, 모노레포-구조, 아키텍처-개요, 설계-대안-OQ, PR-계획-이력, …

### Community 4 - "Community 4"
Cohesion: 0.50
Nodes (4): raw:raw/docs/ops/bootstrap.md, raw:raw/docs/ops/manual-issue-link.md, raw:raw/docs/ops/rate-limits-and-scrape-monitoring.md, Ops-부트스트랩

## Knowledge Gaps
- **12 isolated node(s):** `raw:raw/docs/legal/consent-matrix.md`, `raw:raw/docs/legal/kr-compliance-checklist.md`, `raw:raw/docs/legal/medical-disclaimer.md`, `raw:raw/docs/legal/privacy-labels.md`, `raw:raw/docs/legal/privacy.md` (+7 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `인덱스 (MOC)` connect `Community 3` to `Community 0`, `Community 1`, `Community 2`, `Community 4`?**
  _High betweenness centrality (0.446) - this node is a cross-community bridge._
- **Why does `Legal-컴플라이언스` connect `Community 0` to `Community 2`, `Community 3`?**
  _High betweenness centrality (0.304) - this node is a cross-community bridge._
- **Why does `Ops-부트스트랩` connect `Community 4` to `Community 1`, `Community 2`, `Community 3`?**
  _High betweenness centrality (0.153) - this node is a cross-community bridge._
- **What connects `raw:raw/docs/legal/consent-matrix.md`, `raw:raw/docs/legal/kr-compliance-checklist.md`, `raw:raw/docs/legal/medical-disclaimer.md` to the rest of the system?**
  _12 weakly-connected nodes found - possible documentation gaps or missing edges._