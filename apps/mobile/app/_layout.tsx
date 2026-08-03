import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { AuthProvider, useAuth } from '@/features/auth/auth-context';
import { useAuthGate } from '@/features/auth/use-auth-gate';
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
        <RootLayoutNav />
      </AuthProvider>
    </AppQueryProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { isLoading } = useAuth();
  useAuthGate();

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
      </Stack>
    </ThemeProvider>
  );
}
