import { Stack } from 'expo-router';

import { ko } from '@/shared/i18n/ko';

export default function LegalLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackTitle: ko.common.back,
      }}
    >
      <Stack.Screen name="[slug]" options={{ title: ko.settings.legalSection }} />
    </Stack>
  );
}
