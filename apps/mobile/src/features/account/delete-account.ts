import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';
import { env } from '@/shared/config/env';
import { ko } from '@/shared/i18n/ko';

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Calls Edge `account-delete` with the current user JWT, then local sign-out.
 * Service role is never used on the client.
 */
export async function deleteAccount(): Promise<DeleteAccountResult> {
  if (!isSupabaseReady() || !env.isSupabaseConfigured) {
    return { ok: false, error: ko.auth.notConfigured };
  }

  const client = getSupabase();
  const {
    data: { session },
    error: sessionError,
  } = await client.auth.getSession();

  if (sessionError || !session?.access_token) {
    return { ok: false, error: ko.settings.deleteAccountNeedLogin };
  }

  const url = `${env.supabaseUrl.replace(/\/$/, '')}/functions/v1/account-delete`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: env.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
    });
  } catch {
    return { ok: false, error: ko.settings.deleteAccountNetworkError };
  }

  let body: { ok?: boolean; error?: string; detail?: string } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // non-JSON body
  }

  if (!response.ok || body.ok !== true) {
    const detail = body.detail || body.error;
    return {
      ok: false,
      error: detail
        ? `${ko.settings.deleteAccountFailed} (${detail})`
        : ko.settings.deleteAccountFailed,
    };
  }

  // Session may already be invalid after auth user delete; clear local state.
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    try {
      await client.auth.signOut();
    } catch {
      // ignore — UI will treat success as logged out
    }
  }

  return { ok: true };
}
