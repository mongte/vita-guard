---
title: Ops-푸시-EAS
tags: [ops, push, eas]
status: active
updated: 2026-08-04
---

# Ops-푸시-EAS

> Remote Trust push는 **Expo Go에서 불안정**. PR9 QA는 EAS dev/production build.

## Dose vs Trust
| | Dose | Trust Confirmed |
|--|------|-----------------|
| Channel | local `expo-notifications` | Expo Push API |
| Server | no | `issue-push` + outbox |
| Flag | — | `ff_push_trust` |

## Setup
- `cd apps/mobile && npx eas-cli init` → `extra.eas.projectId`
- Device register: `features/push-register` → `user_devices`
- Claim RPC: `claim_issue_notifications` (SKIP LOCKED, lease)
- Docs: `raw/docs/ops/eas-push.md`, QA: `raw/docs/qa-push.md`

## Suppress (send path)
watch_off · issue_resolved · max_attempts · DeviceNotRegistered · Possible-only never enqueued

## Deep link payload
`{ "url": "vitaguard://products/.../issues/..." }`

## 관련
- [[Trust-Watch]] · [[Edge-Functions]] · [[QA-체크리스트]] · [[알람-체크인]] · [[인덱스 (MOC)]]
