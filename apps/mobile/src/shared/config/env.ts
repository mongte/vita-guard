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
  /** Publishable anon key only — never privileged backend keys in the client */
  supabaseAnonKey: data.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  isSupabaseConfigured: Boolean(data.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  scheme: 'vitaguard' as const,
};
