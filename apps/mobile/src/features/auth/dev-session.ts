import type { Session, User } from '@supabase/supabase-js';

/** Stable fake UUID for local UI/dev only — not a real Supabase user. */
export const DEV_USER_ID = '00000000-0000-4000-8000-0000000000de';

export const DEV_USER_EMAIL = 'dev@vitaguard.local';

/**
 * Synthetic session for Expo Go / simulator when `__DEV__` is true.
 * Enables auth-gate bypass without email OTP. RPC/JWT calls still need a real
 * Supabase session when testing against a live backend.
 */
export function createDevSession(): Session {
  const now = Math.floor(Date.now() / 1000);
  const user: User = {
    id: DEV_USER_ID,
    app_metadata: { provider: 'dev', providers: ['dev'] },
    user_metadata: { dev: true, name: 'Dev User' },
    aud: 'authenticated',
    created_at: new Date().toISOString(),
    email: DEV_USER_EMAIL,
    role: 'authenticated',
    updated_at: new Date().toISOString(),
  };

  return {
    access_token: 'dev-access-token',
    refresh_token: 'dev-refresh-token',
    expires_in: 60 * 60 * 24 * 365,
    expires_at: now + 60 * 60 * 24 * 365,
    token_type: 'bearer',
    user,
  };
}

export function isDevSession(session: Session | null | undefined): boolean {
  return Boolean(session?.user?.id === DEV_USER_ID || session?.user?.app_metadata?.provider === 'dev');
}
