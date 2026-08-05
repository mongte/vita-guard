import { useRouter, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { deactivateAllDevices } from '@/entities/device';
import { useAuth } from '@/features/auth/auth-context';
import {
  isAuthPath,
  normalizeReturnTo,
  saveReturnTo,
} from '@/shared/lib/return-to';
import { remotePushSupported } from '@/shared/lib/runtime';

import { registerPushForCurrentUser } from './register-push';

/**
 * Map design deep links + push data.url into Expo Router hrefs.
 * Delegates to normalizeReturnTo (products → product, stack → tabs).
 */
export function hrefFromPushUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const path = normalizeReturnTo(raw);
  if (path) return path;
  // Fallback if scheme form was odd
  return normalizeReturnTo(raw.replace(/^vitaguard:\/\//i, '/'));
}

function dataUrlFromNotification(
  content: Notifications.NotificationContent | undefined,
): string | null {
  if (!content) return null;
  const data = content.data as Record<string, unknown> | undefined;
  if (!data) return null;
  if (typeof data.url === 'string') return data.url;
  if (typeof data.deepLink === 'string') return data.deepLink;
  return null;
}

/**
 * Registers Expo push token while session is live; refreshes on foreground.
 * Handles notification response → deep link (auth gate + returnTo if logged out).
 *
 * Expo Go: skips remote token registration entirely (SDK 53+ Android ERROR).
 * Local notification tap handling still works for dose alarms.
 */
export function usePushRegister(): void {
  const { session, isLoading } = useAuth();
  const router = useRouter();
  const lastTokenRef = useRef<string | null>(null);
  const handlingRef = useRef(false);
  const canRemotePush = remotePushSupported();

  const sync = useCallback(async () => {
    if (!session) return;
    if (!canRemotePush) return;
    const result = await registerPushForCurrentUser();
    if (result.ok) {
      lastTokenRef.current = result.token;
    }
  }, [session, canRemotePush]);

  useEffect(() => {
    if (isLoading) return;
    if (!session) {
      lastTokenRef.current = null;
      return;
    }
    void sync();
  }, [session, isLoading, sync]);

  useEffect(() => {
    if (!session || !canRemotePush) return;
    const onChange = (next: AppStateStatus) => {
      if (next === 'active') void sync();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [session, sync, canRemotePush]);

  // Best-effort deactivate devices on logout (before session clears)
  useEffect(() => {
    if (isLoading) return;
    if (!session && lastTokenRef.current) {
      // Session already gone — deactivateAllDevices needs user; skip.
      lastTokenRef.current = null;
    }
  }, [session, isLoading]);

  useEffect(() => {
    async function openFromResponse(
      response: Notifications.NotificationResponse | null,
    ) {
      if (!response || handlingRef.current) return;
      const url = dataUrlFromNotification(response.notification.request.content);
      const href = hrefFromPushUrl(url);
      if (!href || isAuthPath(href)) return;

      handlingRef.current = true;
      try {
        if (!session) {
          await saveReturnTo(href);
          router.replace('/(auth)/login' as Href);
          return;
        }
        router.push(href as Href);
      } finally {
        // allow future taps
        setTimeout(() => {
          handlingRef.current = false;
        }, 500);
      }
    }

    // Local dose notification taps — safe in Expo Go (not remote push token API)
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void openFromResponse(response);
    });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      void openFromResponse(response);
    });

    return () => sub.remove();
  }, [session, router]);
}

/** Call from signOut path while session is still valid. */
export async function revokePushOnSignOut(): Promise<void> {
  try {
    await deactivateAllDevices();
  } catch {
    // best-effort
  }
}
