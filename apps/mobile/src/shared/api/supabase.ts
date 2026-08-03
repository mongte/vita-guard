import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { env } from '@/shared/config/env';

/**
 * Lazy Supabase client (publishable anon key only).
 * Session storage: AsyncStorage for PR1 (matches design AsyncStorage option).
 * Follow-up: consider expo-secure-store adapter for session token hardening.
 */

let client: SupabaseClient | null = null;

export function isSupabaseReady(): boolean {
  return env.isSupabaseConfigured;
}

/**
 * Returns the shared client. Throws if public env is not configured
 * (avoids hitting the real project URL with a dummy key).
 */
export function getSupabase(): SupabaseClient {
  if (!env.isSupabaseConfigured || !env.supabaseAnonKey) {
    throw new Error(
      'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env',
    );
  }
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/**
 * Back-compat accessor used by feature code that already guards with
 * `env.isSupabaseConfigured` / `isSupabaseReady()` before calling.
 */
export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const real = getSupabase();
    const value = Reflect.get(real as object, prop, receiver) as unknown;
    if (typeof value === 'function') {
      return (value as (...args: unknown[]) => unknown).bind(real);
    }
    return value;
  },
});
