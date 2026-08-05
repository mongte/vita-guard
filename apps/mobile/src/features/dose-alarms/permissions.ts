import { Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { isExpoGo } from '@/shared/lib/runtime';

import { DOSE_CHANNEL_ID, TRUST_CHANNEL_ID } from './notification-ids';

export type DosePermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

let disabledExpoGoPushAutoReg = false;

/**
 * Stop expo-notifications DevicePushToken auto-registration in Expo Go
 * (avoids further getDevicePushTokenAsync → Android console.error).
 */
async function disableExpoGoPushAutoRegistration(): Promise<void> {
  if (disabledExpoGoPushAutoReg || !isExpoGo()) return;
  disabledExpoGoPushAutoReg = true;
  try {
    await Notifications.setAutoServerRegistrationEnabledAsync(false);
  } catch {
    // Module may be unavailable — ignore
  }
}

export function notificationsSupported(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/** Ensure Android channels exist (no-op on iOS/web). */
export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await disableExpoGoPushAutoRegistration();

  await Notifications.setNotificationChannelAsync(DOSE_CHANNEL_ID, {
    name: '복용 알람',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0a7f5a',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });

  // Trust remote channel only useful outside Expo Go; still create for consistency.
  await Notifications.setNotificationChannelAsync(TRUST_CHANNEL_ID, {
    name: '공표 알림',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#dc2626',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function getDosePermissionStatus(): Promise<DosePermissionStatus> {
  if (!notificationsSupported()) return 'unsupported';
  const settings = await Notifications.getPermissionsAsync();
  if (settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return 'granted';
  }
  if (settings.canAskAgain === false) return 'denied';
  if (
    settings.status === Notifications.PermissionStatus.UNDETERMINED ||
    settings.ios?.status === Notifications.IosAuthorizationStatus.NOT_DETERMINED
  ) {
    return 'undetermined';
  }
  return settings.granted ? 'granted' : 'denied';
}

/**
 * Request alert permission (not silent-only). Korean UX lives in callers.
 */
export async function requestDosePermissions(): Promise<DosePermissionStatus> {
  if (!notificationsSupported()) return 'unsupported';

  await ensureNotificationChannels();

  const current = await getDosePermissionStatus();
  if (current === 'granted') return 'granted';

  const result = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });

  if (result.granted || result.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return 'granted';
  }
  if (result.canAskAgain === false) return 'denied';
  return result.granted ? 'granted' : 'denied';
}

export async function openSystemNotificationSettings(): Promise<void> {
  if (Platform.OS === 'ios') {
    await Linking.openURL('app-settings:');
    return;
  }
  await Linking.openSettings();
}
