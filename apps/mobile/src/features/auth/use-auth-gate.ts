import * as Linking from 'expo-linking';
import { usePathname, useRouter, useSegments, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import {
  consumeReturnTo,
  isAuthPath,
  isDefaultTabPath,
  normalizeReturnTo,
  saveReturnTo,
} from '@/shared/lib/return-to';

import { useAuth } from './auth-context';

/**
 * Build best-effort returnTo: prefer Linking URL (path + query on deep links),
 * then in-app pathname from Expo Router.
 */
async function resolveReturnCandidate(
  pathname: string,
  linkingUrl: string | null,
): Promise<string | null> {
  const fromLive = normalizeReturnTo(linkingUrl);
  if (fromLive && !isAuthPath(fromLive) && !isDefaultTabPath(fromLive)) {
    return fromLive;
  }

  const initial = normalizeReturnTo(await Linking.getInitialURL());
  if (initial && !isAuthPath(initial) && !isDefaultTabPath(initial)) {
    return initial;
  }

  const fromPath = normalizeReturnTo(pathname);
  if (fromPath && !isAuthPath(fromPath) && !isDefaultTabPath(fromPath)) {
    return fromPath;
  }

  return null;
}

/**
 * Redirects unauthenticated users to OTP login and restores returnTo after login.
 * Tabs + protected deep links require a session (ff_anon_search OFF).
 *
 * While `isLoading` is true, callers should not paint protected UI (see RootLayoutNav).
 */
export function useAuthGate() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const linkingUrl = Linking.useURL();
  const router = useRouter();

  /** Single-flight post-login restore (Strict Mode / effect re-entry safe). */
  const restoreOnceRef = useRef(false);
  /** Avoid overlapping unauth redirects while await saveReturnTo. */
  const redirectingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (isLoading) return;

      const root = segments[0];
      const inAuthGroup = root === '(auth)';

      if (!session && !inAuthGroup) {
        if (redirectingRef.current) return;
        redirectingRef.current = true;
        try {
          const candidate = await resolveReturnCandidate(pathname, linkingUrl);
          if (candidate) {
            await saveReturnTo(candidate);
          }
          if (!cancelled) {
            router.replace('/(auth)/login');
          }
        } finally {
          // Allow a later unauth transition (e.g. after sign-out) to run again
          if (!cancelled) {
            redirectingRef.current = false;
          }
        }
        return;
      }

      if (session && inAuthGroup) {
        if (restoreOnceRef.current) return;
        restoreOnceRef.current = true;
        try {
          const returnTo = await consumeReturnTo();
          if (cancelled) return;
          if (returnTo) {
            router.replace(returnTo as Href);
          } else {
            router.replace('/(tabs)');
          }
        } catch {
          if (!cancelled) {
            restoreOnceRef.current = false;
            router.replace('/(tabs)');
          }
        }
        return;
      }

      // Logged out again → allow next login to restore once
      if (!session) {
        restoreOnceRef.current = false;
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [session, isLoading, segments, pathname, linkingUrl, router]);
}
