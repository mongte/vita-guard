# Vita Guard

Korea-first **건강정보 + 습관 가드** 앱 (not a medical device / diagnosis product).

Monorepo scaffold: Expo SDK 54 mobile client, Supabase backend placeholders, pnpm workspaces.

| | |
|---|---|
| **Client** | Expo SDK 54 · Expo Router · FSD-lite |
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
- Expo Go or EAS dev client (SDK 54)

## Setup

### App (client)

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

### Backend (remote Supabase)

Project: [`fxmxhcyfkokagplitdgi`](https://supabase.com/dashboard/project/fxmxhcyfkokagplitdgi)

```bash
supabase login   # or export SUPABASE_ACCESS_TOKEN=...
# optional: SUPABASE_DB_PASSWORD=... SUPABASE_SERVICE_ROLE_KEY=...
./scripts/bootstrap-remote.sh
```

Full checklist: [`docs/ops/bootstrap.md`](docs/ops/bootstrap.md)  
Offline fixture SQL (no network): `cd scripts && npx tsx seed-catalog.ts --sql-out out/seed-fixtures.sql`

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
5. Deep link scheme: `vitaguard://…` (Trust push: `vitaguard://products/:id/issues/:issueId` → product detail + highlight)

## Push (PR9)

| Concern | Approach |
|---------|----------|
| Dose | Local `expo-notifications` |
| Trust Confirmed | Remote Expo Push via Edge `issue-push` (SKIP LOCKED claim) |
| Tokens | `user_devices` upsert on foreground / permission |
| Builds | **EAS dev builds** — Expo Go remote push is unreliable |
| Flag | `app_config.ff_push_trust` (false until EAS QA) |

Ops: [docs/ops/eas-push.md](docs/ops/eas-push.md) · QA: [docs/qa-push.md](docs/qa-push.md)

Legal disclaimer (login + settings): 건강정보·습관 앱 · 의료 진단/치료 아님.

## Compliance (PR10b)

| Surface | Location |
|---------|----------|
| Privacy / terms / medical disclaimer stubs | `docs/legal/*` (Korean-first; counsel review) |
| Consent matrix | `docs/legal/consent-matrix.md` |
| KR checklist + 국외 이전 | `docs/legal/kr-compliance-checklist.md` |
| Store privacy labels map | `docs/legal/privacy-labels.md` |
| Account purge Edge | `supabase/functions/account-delete` (user JWT; **service role server-only**) |
| In-app Settings | Legal links + account delete confirm → Edge |

Deploy account-delete:

```bash
supabase functions deploy account-delete --project-ref fxmxhcyfkokagplitdgi
```

See `supabase/functions/account-delete/README.md` for secrets.

## CI

GitHub Actions (`.github/workflows/ci.yml`):

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`
3. `pnpm typecheck`
4. Grep guard: no `service_role` in `apps/mobile`

## Legal posture

Vita Guard is a **health-information and habit** product. It is **not** a medical device and does not provide diagnosis or treatment advice.
