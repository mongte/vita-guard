import { z } from 'zod';

/**
 * Public client env only. Service role key must never appear here.
 * Project ref: fxmxhcyfkokagplitdgi
 */
const envSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z
    .string()
    .url()
    .default('https://fxmxhcyfkokagplitdgi.supabase.co'),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
});

if (!parsed.success) {
  console.warn('[env] Invalid public env:', parsed.error.flatten().fieldErrors);
}

const data = parsed.success
  ? parsed.data
  : {
      EXPO_PUBLIC_SUPABASE_URL: 'https://fxmxhcyfkokagplitdgi.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined as string | undefined,
    };

export const env = {
  supabaseUrl: data.EXPO_PUBLIC_SUPABASE_URL,
  /** Anon key only — never service_role */
  supabaseAnonKey: data.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  isSupabaseConfigured: Boolean(data.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  scheme: 'vitaguard' as const,
};
