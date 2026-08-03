# Vita Guard

Korea-first **건강정보 + 습관 가드** 앱 (not a medical device / diagnosis product).

Monorepo scaffold: Expo SDK 53 mobile client, Supabase backend placeholders, pnpm workspaces.

| | |
|---|---|
| **Client** | Expo SDK 53 · Expo Router · FSD-lite |
| **Auth** | Email OTP (6-digit) primary · magic link secondary |
| **Data** | Supabase project `fxmxhcyfkokagplitdgi` · TanStack Query v5 · zod boundaries |
| **Scheme** | `vitaguard://` |
| **Search** | Login required (`ff_anon_search` OFF) |
| **Observability** | Optional Sentry (`EXPO_PUBLIC_SENTRY_DSN`) · funnel helpers (console/placeholder) |

## Layout

```text
vita-guard/
  apps/mobile/          # Expo RN (this PR)
  packages/             # shared packages (later)
  supabase/             # migrations, functions (later PRs)
  scripts/              # seed / audit scripts (later)
  docs/
  .github/workflows/ci.yml
  pnpm-workspace.yaml
```

### Mobile FSD-lite

```text
apps/mobile/
  app/                  # Expo Router (thin routes)
  src/
    pages/              # screen composition (stubs)
    widgets/
    features/           # auth, …
    entities/
    shared/             # api, i18n/ko.ts, query, ui, lib
```

## Prerequisites

- Node.js ≥ 20
- [pnpm](https://pnpm.io) 9.x
- Expo Go or EAS dev client (SDK 53)

## Setup

```bash
# from repo root
pnpm install

# copy env and fill the anon key from Supabase dashboard
cp apps/mobile/.env.example apps/mobile/.env
# EXPO_PUBLIC_SUPABASE_URL=https://fxmxhcyfkokagplitdgi.supabase.co
# EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key from Project Settings → API>
# EXPO_PUBLIC_SENTRY_DSN=   # optional; leave empty → Sentry no-op

pnpm --filter mobile start
```

Supabase dashboard: https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi

**Never put the service role key in the mobile app or any client bundle.**

### Observability (optional)

- Sentry: set `EXPO_PUBLIC_SENTRY_DSN` and install `@sentry/react-native` when enabling crash reporting. Unset DSN = full no-op.
- Funnels: `authFunnel` / `matchFunnel` / `habitFunnel` / `trustFunnel` under `src/shared/observability` (console in `__DEV__`).
- Ops: [`docs/ops/app_config.md`](docs/ops/app_config.md), [`docs/ops/rate-limits-and-scrape-monitoring.md`](docs/ops/rate-limits-and-scrape-monitoring.md)

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm install` | Install workspace deps |
| `pnpm --filter mobile start` | Expo dev server |
| `pnpm lint` | ESLint (mobile) |
| `pnpm typecheck` | `tsc --noEmit` (mobile) |
| `pnpm ci` | lint + typecheck |

## Auth flow

1. User enters email → `signInWithOtp`
2. User enters 6-digit code → `verifyOtp` (`type: 'email'`)
3. Session persisted via AsyncStorage; restored on cold start
4. Protected routes: if logged out, `returnTo` is saved → OTP login → `router.replace(returnTo)`
5. Deep link scheme: `vitaguard://…`

Legal disclaimer (login + settings): 건강정보·습관 앱 · 의료 진단/치료 아님.

## CI

GitHub Actions (`.github/workflows/ci.yml`):

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`
3. `pnpm typecheck`
4. Grep guard: no `service_role` in `apps/mobile`

## Legal posture

Vita Guard is a **health-information and habit** product. It is **not** a medical device and does not provide diagnosis or treatment advice.
