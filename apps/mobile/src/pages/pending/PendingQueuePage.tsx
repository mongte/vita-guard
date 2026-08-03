import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
} from 'react-native';

import { PendingApiError, type PendingProduct } from '@/entities/pending';
import {
  PendingRow,
  SubmitPendingSheet,
  usePendingList,
} from '@/features/pending-queue';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

/**
 * Unmatched queue list (auth-gated). Open / processing rows; cancel on detail.
 */
export function PendingQueuePage() {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch, isFetching } = usePendingList();
  const [sheetOpen, setSheetOpen] = useState(false);

  const items = data ?? [];

  function errorMessage(): string {
    if (error instanceof PendingApiError) {
      if (error.code === 'not_authenticated') return ko.search.loginRequired;
      if (error.code === 'not_configured') return ko.auth.notConfigured;
    }
    return ko.pending.loadFailed;
  }

  function onSelect(item: PendingProduct) {
    router.push(`/pending/${item.id}` as Href);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.pending.queueTitle}</Text>
      <Text style={[styles.subtitle, { color: palette.muted }]}>
        {ko.pending.queueSubtitle}
      </Text>

      <Pressable
        style={[styles.cta, { backgroundColor: palette.tint }]}
        onPress={() => setSheetOpen(true)}
        accessibilityRole="button"
      >
        <Text style={styles.ctaText}>{ko.pending.manualSubmit}</Text>
      </Pressable>

      {isLoading ? (
        <View style={styles.center} lightColor="transparent" darkColor="transparent">
          <ActivityIndicator color={palette.tint} />
          <Text style={[styles.status, { color: palette.muted }]}>{ko.common.loading}</Text>
        </View>
      ) : null}

      {isError ? (
        <View lightColor="transparent" darkColor="transparent">
          <Text style={[styles.status, { color: palette.danger }]}>{errorMessage()}</Text>
          <Pressable onPress={() => void refetch()}>
            <Text style={{ color: palette.tint, fontWeight: '600' }}>{ko.common.retry}</Text>
          </Pressable>
        </View>
      ) : null}

      {!isLoading && !isError && items.length === 0 ? (
        <Text style={[styles.status, { color: palette.muted }]}>{ko.pending.queueEmpty}</Text>
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshing={isFetching && !isLoading}
        onRefresh={() => void refetch()}
        renderItem={({ item }) => <PendingRow item={item} onPress={onSelect} />}
        ItemSeparatorComponent={() => (
          <View style={styles.sep} lightColor="transparent" darkColor="transparent" />
        )}
      />

      <Text style={[styles.note, { color: palette.muted }]}>{ko.pending.retentionNote}</Text>

      <SubmitPendingSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSuccess={(id) => router.push(`/pending/${id}` as Href)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 12,
    lineHeight: 18,
  },
  cta: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  ctaText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  status: {
    fontSize: 13,
    marginBottom: 8,
    lineHeight: 18,
  },
  list: {
    paddingBottom: 16,
  },
  sep: {
    height: 8,
  },
  note: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 4,
  },
});
