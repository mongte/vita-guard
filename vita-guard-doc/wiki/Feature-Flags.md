---
title: Feature-Flags
tags: [flags, app_config]
status: active
updated: 2026-08-04
---

# Feature-Flags

> Server flags in `public.app_config` (KD28). Client: RPC **`get_app_config` only**. No table SELECT.

## MVP seeds

| Key | Default | Notes |
|-----|---------|-------|
| `ff_llm_match_assist` | `false` | rank assist only |
| `ff_llm_issue_link` | `false` | issue LLM off |
| `ff_ocr_enabled` | `false` | OCR stretch |
| `ff_push_trust` | `false` until PR9 QA | Confirmed remote push |
| `ff_anon_search` | **`false` locked** | login for search/detail |
| `match_rerank_epsilon` | `0.08` | LLM re-rank threshold |
| `rpc_limit_match_products` | `60` /user/hour | tune without redeploy |
| `rpc_limit_get_product_detail` | `120` /user/hour | tune without redeploy |

## Client
- Entity: `entities/app-config`
- Cache short TTL via TanStack Query (5–15 min)
- Rollback = SQL flip flags; no app release

## Ops doc
`raw/docs/ops/app_config.md`

## 관련
- [[RPC-API]] · [[카탈로그-매칭]] · [[Ops-푸시-EAS]] · [[인덱스 (MOC)]]
