/**
 * Thin analytics provider.
 * Default: console in __DEV__, silent no-op in production until a real provider is plugged in.
 * No third-party SDK required for MVP.
 */

import type { AnalyticsProps, AnalyticsProvider } from './types';

const consoleProvider: AnalyticsProvider = {
  track(event, props) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.log('[analytics]', event, props ?? {});
    }
  },
};

const silentProvider: AnalyticsProvider = {
  track() {
    // production placeholder — swap via setAnalyticsProvider
  },
};

let provider: AnalyticsProvider = __DEV__ ? consoleProvider : silentProvider;

export function setAnalyticsProvider(next: AnalyticsProvider): void {
  provider = next;
}

export function track(event: string, props?: AnalyticsProps): void {
  try {
    provider.track(event, props);
  } catch {
    // never throw from analytics
  }
}
