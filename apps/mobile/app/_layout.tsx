// BEFORE expo-notifications (via dose-alarms / push-register): silence Expo Go push ERROR
import '@/shared/lib/install-expo-go-guards';

import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { AuthProvider, useAuth } from '@/features/auth/auth-context';
import { useAuthGate } from '@/features/auth/use-auth-gate';
import { useIntakeQueueFlush } from '@/features/check-in';
import { DoseAlarmProvider } from '@/features/dose-alarms';
import { usePushRegister } from '@/features/push-register';
import { captureException, initSentry } from '@/shared/observability';
import { AppQueryProvider } from '@/shared/query/provider';
import { useColorScheme } from '@/shared/ui/useColorScheme';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

// Optional Sentry — no-op when EXPO_PUBLIC_SENTRY_DSN is unset
initSentry();

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });

  useEffect(() => {
    if (error) {
      captureException(error, { phase: 'font_load' });
      throw error;
    }
  }, [error]);

  if (!loaded) {
    return null;
  }

  return (
    <AppQueryProvider>
      <AuthProvider>
        <DoseAlarmProvider>
          <RootLayoutNav />
        </DoseAlarmProvider>
      </AuthProvider>
    </AppQueryProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { isLoading } = useAuth();
  useAuthGate();
  // Offline LWW check-in queue flush (PR7)
  useIntakeQueueFlush();
  // Expo push token → user_devices + notification deep links (PR9)
  usePushRegister();

  // Keep native splash up until fonts + session restore are ready (no tab flash).
  useEffect(() => {
    if (!isLoading) {
      void SplashScreen.hideAsync();
    }
  }, [isLoading]);

  if (isLoading) {
    return null;
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
<Stack.Screen
          name="product/[id]"
          options={{ title: '제품', headerBackTitle: '뒤로' }}
        />
        <Stack.Screen
          name="pending/index"
          options={{ title: '미등록 요청', headerBackTitle: '뒤로' }}
        />
        <Stack.Screen
          name="pending/[id]"
          options={{ title: '요청 상태', headerBackTitle: '뒤로' }}
        />
        <Stack.Screen name="legal" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}
