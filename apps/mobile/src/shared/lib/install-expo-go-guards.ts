/**
 * Install BEFORE any `expo-notifications` import (see apps/mobile/index.js entry).
 *
 * Expo Go SDK 53+ Android: loading expo-notifications runs DevicePushTokenAutoRegistration
 * → addPushTokenListener → console.error (red LogBox). That is library noise; remote push
 * is unavailable in Expo Go. Local dose scheduling still works.
 *
 * Filter is message-based (not only isRunningInExpoGo) so it still applies if Expo
 * detection fails or import order is odd.
 */
import { LogBox } from 'react-native';

let installed = false;

function messageText(args: unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === 'string') return a;
      if (a instanceof Error) return a.message;
      try {
        return String(a);
      } catch {
        return '';
      }
    })
    .join(' ');
}

function isExpoNotificationsGoNoise(text: string): boolean {
  const t = text.toLowerCase();
  const mentionsNotifications =
    t.includes('expo-notifications') || t.includes('exponotifications');
  const mentionsGoLimit =
    t.includes('expo go') ||
    t.includes('development build') ||
    t.includes('remote notifications') ||
    t.includes('not fully supported') ||
    t.includes('removed from expo go');
  return mentionsNotifications && mentionsGoLimit;
}

export function installExpoGoGuards(): void {
  if (installed) return;
  installed = true;

  if (!__DEV__) return;

  LogBox.ignoreLogs([
    'expo-notifications: Android Push notifications (remote notifications) functionality provided by expo-notifications was removed from Expo Go',
    '`expo-notifications` functionality is not fully supported in Expo Go',
    'We recommend you instead use a development build to avoid limitations',
    'Use a development build instead of Expo Go',
    'expo-notifications',
    'development build',
    'Expo Go',
  ]);

  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (isExpoNotificationsGoNoise(messageText(args))) return;
    originalError(...(args as Parameters<typeof console.error>));
  };

  const originalWarn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    if (isExpoNotificationsGoNoise(messageText(args))) return;
    originalWarn(...(args as Parameters<typeof console.warn>));
  };
}

installExpoGoGuards();
