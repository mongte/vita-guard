/**
 * Optional Sentry wiring.
 *
 * - No-op when `EXPO_PUBLIC_SENTRY_DSN` is unset (default for local/MVP).
 * - When DSN is set, dynamically loads `@sentry/react-native` if installed.
 * - Never send PII (email, names, barcodes, health free-text).
 *
 * Enable in production:
 *   pnpm --filter mobile add @sentry/react-native
 *   EXPO_PUBLIC_SENTRY_DSN=https://…@….ingest.sentry.io/…
 *   (optional Expo plugin in app.json — see Sentry Expo docs)
 */

import { env } from '@/shared/config/env';

import type { AnalyticsProps, SentryLike } from './types';

const noopSentry: SentryLike = {
  init: () => undefined,
  captureException: (error, context) => {
    if (__DEV__) {
      console.error('[sentry-noop] exception', error, context?.extra);
    }
  },
  captureMessage: (message, level = 'info') => {
    if (__DEV__) {
      console.log(`[sentry-noop] ${level}:`, message);
    }
  },
};

let client: SentryLike = noopSentry;
let initialized = false;

function tryLoadSentryNative(): SentryLike | null {
  try {
    // Optional peer: not a hard dependency so DSN-free installs stay light.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@sentry/react-native') as SentryLike;
    if (mod && typeof mod.init === 'function') {
      return mod;
    }
  } catch {
    // Package not installed — stay no-op even if DSN is set.
  }
  return null;
}

/**
 * Call once at app bootstrap (root layout). Safe to call multiple times.
 */
export function initSentry(): void {
  if (initialized) return;
  initialized = true;

  const dsn = env.sentryDsn;
  if (!dsn) {
    client = noopSentry;
    return;
  }

  const native = tryLoadSentryNative();
  if (!native) {
    console.warn(
      '[sentry] EXPO_PUBLIC_SENTRY_DSN is set but @sentry/react-native is not installed. Install it to enable crash reporting.',
    );
    client = noopSentry;
    return;
  }

  try {
    native.init({
      dsn,
      enabled: true,
      tracesSampleRate: 0.1,
      sendDefaultPii: false,
      environment: __DEV__ ? 'development' : 'production',
    });
    client = native;
  } catch (e) {
    console.warn('[sentry] init failed; falling back to no-op', e);
    client = noopSentry;
  }
}

export function isSentryEnabled(): boolean {
  return Boolean(env.sentryDsn) && client !== noopSentry;
}

/** Capture unexpected errors. Strip PII before calling. */
export function captureException(error: unknown, extra?: AnalyticsProps): void {
  client.captureException(error, extra ? { extra } : undefined);
}

/** Non-fatal messages / breadcrumbs-lite. */
export function captureMessage(
  message: string,
  level: 'fatal' | 'error' | 'warning' | 'info' | 'debug' = 'info',
): void {
  client.captureMessage(message, level);
}
