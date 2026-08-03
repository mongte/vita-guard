import * as Linking from 'expo-linking';
import { usePathname, useRouter, useSegments, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import {
  clearReturnTo,
  isAuthPath,
  isDefaultTabPath,
  normalizeReturnTo,
  peekReturnTo,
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
 *
 * Cancel safety (Issues 4 & 15):
 * - Unauth: `redirectingRef` always cleared in `finally` so cancel cannot stick the flag.
 * - Restore: peek first; clear only after a non-cancelled navigate; on cancel before
 *   navigate, reset `restoreOnceRef` and leave storage intact (re-save if already cleared).
 */
export function useAuthGate() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const linkingUrl = Linking.useURL();
  const router = useRouter();

  /** Single-flight post-login restore (Strict Mode / effect re-entry safe). */
  const restoreOnceRef = useRef(false);
  /** True while an unauth redirect is in flight (never left sticky on cancel). */
  const redirectingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (isLoading) return;

      const root = segments[0];
      const inAuthGroup = root === '(auth)';
      // Legal docs (privacy/terms/disclaimer) are public — consent matrix / pre-signup
      const inLegalGroup = root === 'legal';

      if (!session && !inAuthGroup && !inLegalGroup) {
        if (redirectingRef.current) return;
        redirectingRef.current = true;
        try {
          const candidate = await resolveReturnCandidate(pathname, linkingUrl);
          if (cancelled) return;
          if (candidate) {
            await saveReturnTo(candidate);
          }
          if (cancelled) return;
          router.replace('/(auth)/login');
        } finally {
          // Always clear — never leave sticky true after cancel (Issue 15)
          redirectingRef.current = false;
        }
        return;
      }

      if (session && inAuthGroup) {
        if (restoreOnceRef.current) return;
        restoreOnceRef.current = true;

        try {
          // Peek first — do not wipe storage until navigate is committed (Issue 4)
          const returnTo = await peekReturnTo();
          if (cancelled) {
            restoreOnceRef.current = false;
            return;
          }

          // Clear, then navigate; if cancelled between clear and replace, re-save
          await clearReturnTo();
          if (cancelled) {
            if (returnTo) {
              await saveReturnTo(returnTo);
            }
            restoreOnceRef.current = false;
            return;
          }

          router.replace((returnTo ?? '/(tabs)') as Href);
        } catch {
          restoreOnceRef.current = false;
          if (!cancelled) {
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
