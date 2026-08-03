import { Platform } from 'react-native';

import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

export class DeviceApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'DeviceApiError';
    this.code = code;
  }
}

export type DevicePlatform = 'ios' | 'android' | 'web';

function mapPlatform(): DevicePlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

async function requireUserId(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) {
    throw new DeviceApiError(error?.message ?? 'not authenticated', 'not_authenticated');
  }
  return data.user.id;
}

/**
 * Upsert Expo push token into user_devices (unique user_id + expo_push_token).
 * Refreshes last_seen_at and reactivates if previously deactivated.
 */
export async function registerExpoPushToken(expoPushToken: string): Promise<void> {
  if (!isSupabaseReady()) {
    throw new DeviceApiError('Supabase is not configured', 'not_configured');
  }
  const token = expoPushToken.trim();
  if (!token) {
    throw new DeviceApiError('empty token', 'invalid_token');
  }

  const userId = await requireUserId();
  const now = new Date().toISOString();

  const { error } = await getSupabase().from('user_devices').upsert(
    {
      user_id: userId,
      expo_push_token: token,
      platform: mapPlatform(),
      is_active: true,
      last_seen_at: now,
    },
    { onConflict: 'user_id,expo_push_token' },
  );

  if (error) {
    throw new DeviceApiError(error.message, error.code ?? 'api_error');
  }
}

/** Soft-deactivate all of the current user's devices (logout / revoke). */
export async function deactivateAllDevices(): Promise<void> {
  if (!isSupabaseReady()) return;

  const { data } = await getSupabase().auth.getUser();
  if (!data.user) return;

  await getSupabase()
    .from('user_devices')
    .update({ is_active: false, last_seen_at: new Date().toISOString() })
    .eq('user_id', data.user.id)
    .eq('is_active', true);
}

/** Soft-deactivate a single token (e.g. token rotation). */
export async function deactivateExpoPushToken(expoPushToken: string): Promise<void> {
  if (!isSupabaseReady()) return;
  const token = expoPushToken.trim();
  if (!token) return;

  const { data } = await getSupabase().auth.getUser();
  if (!data.user) return;

  await getSupabase()
    .from('user_devices')
    .update({ is_active: false, last_seen_at: new Date().toISOString() })
    .eq('user_id', data.user.id)
    .eq('expo_push_token', token);
}
