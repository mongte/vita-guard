import { Stack } from 'expo-router';

import { PendingQueuePage } from '@/pages/pending';
import { ko } from '@/shared/i18n/ko';

/** Unmatched queue list (auth-gated via root useAuthGate). */
export default function PendingQueueRoute() {
  return (
    <>
      <Stack.Screen
        options={{ title: ko.pending.queueTitle, headerBackTitle: ko.common.back }}
      />
      <PendingQueuePage />
    </>
  );
}
