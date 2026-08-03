import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { PendingDetailPage } from '@/pages/pending';
import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

/**
 * Pending status deep link: /pending/:id · vitaguard://pending/:pendingId
 * Auth-gated via root useAuthGate + returnTo.
 */
export default function PendingDetailRoute() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const raw = params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;

  if (!id) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: ko.pending.detailTitle }} />
        <Text>{ko.pending.notFound}</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{ title: ko.pending.detailTitle, headerBackTitle: ko.common.back }}
      />
      <PendingDetailPage pendingId={id} />
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
