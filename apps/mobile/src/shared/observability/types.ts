/**
 * Shared observability types.
 * No PII: never put email, name, barcode raw, stack contents, or free-text health notes.
 */

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

export type AnalyticsProvider = {
  track: (event: string, props?: AnalyticsProps) => void;
};

export type SentryLike = {
  init: (options: {
    dsn: string;
    enabled?: boolean;
    tracesSampleRate?: number;
    sendDefaultPii?: boolean;
    environment?: string;
  }) => void;
  captureException: (error: unknown, context?: { extra?: AnalyticsProps }) => void;
  captureMessage: (
    message: string,
    level?: 'fatal' | 'error' | 'warning' | 'info' | 'debug',
  ) => void;
};
