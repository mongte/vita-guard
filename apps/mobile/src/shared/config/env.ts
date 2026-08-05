import { z } from 'zod';

/**
 * Public client env only. Privileged backend keys must never appear here.
 * Project ref: fxmxhcyfkokagplitdgi
 */
const envSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z
    .string()
    .url()
    .default('https://fxmxhcyfkokagplitdgi.supabase.co'),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  /** Optional. When unset/empty, Sentry is a no-op (see shared/observability/sentry). */
  EXPO_PUBLIC_SENTRY_DSN: z.string().optional(),
});

const parsed = envSchema.safeParse({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
});

if (!parsed.success) {
  console.warn('[env] Invalid public env:', parsed.error.flatten().fieldErrors);
}

const data = parsed.success
  ? parsed.data
  : {
      EXPO_PUBLIC_SUPABASE_URL: 'https://fxmxhcyfkokagplitdgi.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined as string | undefined,
      EXPO_PUBLIC_SENTRY_DSN: undefined as string | undefined,
    };

const trimmedSentryDsn = data.EXPO_PUBLIC_SENTRY_DSN?.trim();
const sentryDsn =
  trimmedSentryDsn && trimmedSentryDsn.length > 0 ? trimmedSentryDsn : undefined;

/** Reject .env.example placeholders so scan/search fail with not_configured, not opaque RPC errors. */
function isRealAnonKey(raw: string | undefined): string | undefined {
  const key = raw?.trim();
  if (!key) return undefined;
  const lower = key.toLowerCase();
  if (
    lower === 'your-anon-key-here' ||
    lower.includes('your-anon') ||
    lower.includes('changeme') ||
    lower === 'placeholder' ||
    key.length < 40
  ) {
    return undefined;
  }
  return key;
}

const supabaseAnonKey = isRealAnonKey(data.EXPO_PUBLIC_SUPABASE_ANON_KEY) ?? '';

export const env = {
  supabaseUrl: data.EXPO_PUBLIC_SUPABASE_URL,
  /** Publishable anon key only — never privileged backend keys in the client */
  supabaseAnonKey,
  isSupabaseConfigured: Boolean(supabaseAnonKey),
  /** Sentry DSN; undefined ⇒ observability/sentry is no-op */
  sentryDsn,
  scheme: 'vitaguard' as const,
};
