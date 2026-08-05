import { useRouter, useSegments, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { clearReturnTo, peekReturnTo, saveReturnTo } from '@/shared/lib/return-to';

import { useAuth } from './auth-context';

/**
 * Login is **optional** for catalog (scan / search / product detail).
 * Stack, intake, pending still need a real session when those APIs are called.
 *
 * Only job here: after a successful login while on `/(auth)/*`, restore `returnTo`
 * (or go to tabs). Does **not** force unauthenticated users to the login screen.
 *
 * While `isLoading` is true, root layout should not paint (see RootLayoutNav).
 */
export function useAuthGate() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  /** Single-flight post-login restore (Strict Mode / effect re-entry safe). */
  const restoreOnceRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (isLoading) return;

      const root = segments[0];
      const inAuthGroup = root === '(auth)';

      // No forced login: unauthenticated users may use tabs/scan freely.

      if (session && inAuthGroup) {
        if (restoreOnceRef.current) return;
        restoreOnceRef.current = true;

        try {
          const returnTo = await peekReturnTo();
          if (cancelled) {
            restoreOnceRef.current = false;
            return;
          }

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

      if (!session) {
        restoreOnceRef.current = false;
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [session, isLoading, segments, router]);
}
