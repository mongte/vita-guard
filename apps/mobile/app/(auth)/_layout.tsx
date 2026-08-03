import { Stack } from 'expo-router';

import { ko } from '@/shared/i18n/ko';

export default function AuthLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="login"
        options={{ title: ko.auth.loginTitle, headerShown: true }}
      />
      <Stack.Screen
        name="verify-otp"
        options={{ title: ko.auth.verifyTitle, headerShown: true }}
      />
    </Stack>
  );
}
