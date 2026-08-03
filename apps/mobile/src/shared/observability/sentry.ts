/**
 * Optional Sentry wiring (MVP: always no-op).
 *
 * Hard-importing `@sentry/react-native` when not installed breaks Metro
 * optional-dependency serialization (path.relative undefined).
 * Install Sentry + re-enable dynamic load when production crash reporting is needed.
 */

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

/**
 * Call once at app bootstrap (root layout). Safe to call multiple times.
 */
export function initSentry(): void {
  if (initialized) return;
  initialized = true;
  client = noopSentry;
  // Production: install @sentry/react-native and init with EXPO_PUBLIC_SENTRY_DSN.
}

/** Always false in MVP no-op mode. */
export function isSentryEnabled(): boolean {
  return false;
}

export function captureException(
  error: unknown,
  context?: { extra?: AnalyticsProps; phase?: string },
): void {
  const extra = {
    ...(context?.extra ?? {}),
    ...(context?.phase ? { phase: context.phase } : {}),
  };
  client.captureException(error, Object.keys(extra).length ? { extra } : undefined);
}

export function captureMessage(
  message: string,
  level: 'info' | 'warning' | 'error' = 'info',
): void {
  client.captureMessage(message, level);
}
