---
title: 인증-Auth
tags: [auth, otp, client]
status: active
updated: 2026-08-04
---

# 인증-Auth

> MVP: **Email OTP 6자리 인앱** primary (KD24). Magic link secondary. Social post-MVP.

## Flow
1. Email → `signInWithOtp`
2. 6-digit → `verifyOtp` (`type: 'email'`)
3. Session → AsyncStorage; cold start restore
4. Protected: logout 시 `returnTo` 저장 → OTP → `router.replace(returnTo)`

## Code
- Routes: `app/(auth)/login.tsx`, `verify-otp.tsx`
- Feature: `src/features/auth/` (context, schemas, use-auth-gate, dev-session)
- Scheme: `vitaguard://`

## Deep link + auth
Auth required routes (`pending/*`, Trust issue links 등): 세션 없으면 returnTo → 로그인 후 원 경로. blank Home에 방치 금지.

## Search gate
`ff_anon_search = false` → search/detail login required.

## 관련
- [[모바일-FSD]] · [[Feature-Flags]] · [[보안-RLS]] · [[인덱스 (MOC)]]
