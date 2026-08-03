import { useRouter, useSegments, type Href } from 'expo-router';
import { useEffect } from 'react';

import { consumeReturnTo, saveReturnTo } from '@/shared/lib/return-to';

import { useAuth } from './auth-context';

/**
 * Redirects unauthenticated users to OTP login and restores returnTo after login.
 * Tabs + protected deep links require a session (ff_anon_search OFF).
 */
export function useAuthGate() {
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const root = segments[0];
    const inAuthGroup = root === '(auth)';

    if (!session && !inAuthGroup) {
      const path = '/' + segments.join('/');
      if (path !== '/' && path !== '/(tabs)' && path !== '/(tabs)/') {
        void saveReturnTo(path);
      }
      router.replace('/(auth)/login');
      return;
    }

    if (session && inAuthGroup) {
      void (async () => {
        const returnTo = await consumeReturnTo();
        if (returnTo) {
          router.replace(returnTo as Href);
        } else {
          router.replace('/(tabs)');
        }
      })();
    }
  }, [session, isLoading, segments, router]);
}
