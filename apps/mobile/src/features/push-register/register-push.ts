import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { registerExpoPushToken } from '@/entities/device';
import {
  ensureNotificationChannels,
  getDosePermissionStatus,
  notificationsSupported,
} from '@/features/dose-alarms/permissions';
import { isExpoGo, remotePushSupported } from '@/shared/lib/runtime';

export type PushRegisterResult =
  | { ok: true; token: string }
  | { ok: false; reason: string };

function resolveEasProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: string } }
    | undefined;
  const fromExtra = extra?.eas?.projectId;
  if (typeof fromExtra === 'string' && fromExtra.trim()) return fromExtra.trim();

  const fromEas = (Constants as { easConfig?: { projectId?: string } }).easConfig
    ?.projectId;
  if (typeof fromEas === 'string' && fromEas.trim()) return fromEas.trim();

  return null;
}

/**
 * Request/ensure permission + Android channels, fetch Expo push token,
 * upsert into user_devices. Safe to call on foreground / permission grant.
 *
 * Expo Go: remote push removed (SDK 53+ Android logs ERROR if token APIs used).
 * Skip token fetch in Expo Go — use EAS development builds for Trust remote push.
 * Local dose alarms do not need this function.
 */
export async function registerPushForCurrentUser(): Promise<PushRegisterResult> {
  if (!notificationsSupported()) {
    return { ok: false, reason: 'unsupported_platform' };
  }

  // Web cannot receive Expo remote push in this app
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'web' };
  }

  // Never call getExpoPushTokenAsync in Expo Go (Android console.error redbox noise).
  if (!remotePushSupported() || isExpoGo()) {
    return { ok: false, reason: 'expo_go_no_remote_push' };
  }

  await ensureNotificationChannels();

  const permission = await getDosePermissionStatus();
  if (permission !== 'granted') {
    return { ok: false, reason: `permission_${permission}` };
  }

  const projectId = resolveEasProjectId();
  // Without projectId, Expo may still return a token in some environments;
  // pass projectId when available (EAS builds).
  let tokenResponse: Notifications.ExpoPushToken;
  try {
    tokenResponse = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'token_error';
    return { ok: false, reason: msg };
  }

  const token = tokenResponse.data?.trim();
  if (!token) {
    return { ok: false, reason: 'empty_token' };
  }

  try {
    await registerExpoPushToken(token);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'register_failed';
    return { ok: false, reason: msg };
  }

  return { ok: true, token };
}
