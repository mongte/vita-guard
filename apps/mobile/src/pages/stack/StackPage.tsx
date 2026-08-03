import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
} from 'react-native';

import { StackApiError, type StackTodayItem } from '@/entities/stack';
import { EditStackItemSheet } from '@/features/stack-edit';
import { useMyStackToday } from '@/features/stack-today';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { StackItemRow } from '@/widgets/today-stack';

/**
 * My Stack list — hydrate only via get_my_stack_today RPC.
 * Tap row → edit interval / started_at / swap / deactivate.
 */
export function StackPage() {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch, isRefetching } = useMyStackToday();
  const [editing, setEditing] = useState<StackTodayItem | null>(null);

  const items = data ?? [];

  const onStartSwap = useCallback(() => {
    router.push('/(tabs)/search' as Href);
  }, [router]);

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.tint} size="large" />
        <Text style={[styles.status, { color: palette.muted }]}>{ko.common.loading}</Text>
      </View>
    );
  }

  if (isError) {
    const msg =
      error instanceof StackApiError && error.code === 'not_configured'
        ? ko.auth.notConfigured
        : error instanceof StackApiError && error.code === 'not_authenticated'
          ? ko.home.empty
          : ko.stack.loadFailed;
    return (
      <View style={styles.center}>
        <Text style={[styles.status, { color: palette.danger }]}>{msg}</Text>
        <Pressable
          style={[styles.retry, { borderColor: palette.border }]}
          onPress={() => void refetch()}
        >
          <Text style={{ fontWeight: '600' }}>{ko.common.retry}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <View style={styles.container}>
        <Text style={styles.title}>{ko.stack.title}</Text>
        <Text style={[styles.hint, { color: palette.muted }]}>{ko.stack.subtitle}</Text>

        {items.length === 0 ? (
          <View
            style={[styles.emptyCard, { borderColor: palette.border }]}
            lightColor={palette.card}
            darkColor={palette.card}
          >
            <Text style={styles.emptyTitle}>{ko.stack.emptyTitle}</Text>
            <Text style={[styles.emptyBody, { color: palette.muted }]}>
              {ko.stack.emptyBody}
            </Text>
            <Pressable
              style={[styles.cta, { backgroundColor: palette.tint }]}
              onPress={() => router.push('/(tabs)/search' as Href)}
            >
              <Text style={styles.ctaText}>{ko.stack.goSearch}</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.stack_item_id}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={palette.tint}
              />
            }
            ItemSeparatorComponent={() => (
              <View style={styles.sep} lightColor="transparent" darkColor="transparent" />
            )}
            renderItem={({ item }) => (
              <StackItemRow item={item} onPress={setEditing} showIntake />
            )}
            ListFooterComponent={
              <Text style={[styles.footer, { color: palette.muted }]}>
                {ko.stack.editHint}
              </Text>
            }
          />
        )}
      </View>

      <EditStackItemSheet
        visible={editing != null}
        item={editing}
        onClose={() => setEditing(null)}
        onStartSwap={onStartSwap}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  status: {
    fontSize: 14,
    textAlign: 'center',
  },
  retry: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 12,
    lineHeight: 18,
  },
  list: {
    paddingBottom: 40,
  },
  sep: {
    height: 10,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  cta: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  ctaText: {
    color: '#fff',
    fontWeight: '700',
  },
  footer: {
    fontSize: 12,
    marginTop: 16,
    lineHeight: 17,
  },
});
