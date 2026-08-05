import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
} from 'react-native';

import { StackApiError, type StackTodayItem } from '@/entities/stack';
import { useDoseAlarmSync } from '@/features/dose-alarms';
import { EditStackItemSheet } from '@/features/stack-edit';
import { useMyStackToday } from '@/features/stack-today';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { PermissionBanner } from '@/widgets/alarms';
import { StackItemRow } from '@/widgets/today-stack';

/**
 * My Stack list — hydrate only via get_my_stack_today RPC.
 * Tap row → edit schedule / alarms / interval.
 * Deep links:
 * - `?edit=<stack_item_id>` opens edit (optional / legacy)
 * - `?toast=add|swap` shows success banner after confirm two-step (KD-S21)
 */
export function StackPage() {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch, isRefetching } = useMyStackToday();
  const { permission, ensurePermissionAndSync } = useDoseAlarmSync();
  const [editing, setEditing] = useState<StackTodayItem | null>(null);
  const [afterAddBanner, setAfterAddBanner] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const params = useLocalSearchParams<{
    edit?: string | string[];
    toast?: string | string[];
  }>();
  const editParam = Array.isArray(params.edit) ? params.edit[0] : params.edit;
  const toastParam = Array.isArray(params.toast) ? params.toast[0] : params.toast;
  const handledEditRef = useRef<string | null>(null);
  const handledToastRef = useRef<string | null>(null);

  const items = useMemo(() => data ?? [], [data]);

  // Open edit sheet when deep-linked with ?edit= (manual / optional post-add).
  useEffect(() => {
    if (!editParam || !items.length) return;
    if (handledEditRef.current === editParam) return;
    const found = items.find((i) => i.stack_item_id === editParam);
    if (!found) return;
    handledEditRef.current = editParam;
    setEditing(found);
    setAfterAddBanner(true);
    // Clear query so back/refresh doesn't re-open unexpectedly
    router.replace('/(tabs)/stack' as Href);
  }, [editParam, items, router]);

  // Success toast after confirm schedule step (no forced edit sheet).
  // Reset dedupe ref when query is cleared so consecutive add/swap toasts reappear.
  useEffect(() => {
    if (!toastParam) {
      handledToastRef.current = null;
      return;
    }
    if (handledToastRef.current === toastParam) return;
    handledToastRef.current = toastParam;
    switch (toastParam) {
      case 'swap':
        setToastMsg(ko.stack.swapSuccess);
        break;
      case 'swap_quiet':
        setToastMsg(ko.stack.swapSuccessQuiet);
        break;
      case 'add_quiet':
        setToastMsg(ko.stack.addSuccess);
        break;
      case 'add':
      default:
        setToastMsg(ko.stack.addSuccessWithAlarm);
        break;
    }
    router.replace('/(tabs)/stack' as Href);
  }, [toastParam, router]);

  const onStartSwap = useCallback(() => {
    router.push('/(tabs)/search' as Href);
  }, [router]);

  const onCloseEdit = useCallback(() => {
    setEditing(null);
    setAfterAddBanner(false);
  }, []);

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

        <PermissionBanner
          permission={permission}
          onRequest={() => void ensurePermissionAndSync()}
        />

        {toastMsg ? (
          <View
            style={[styles.toast, { borderColor: palette.border, backgroundColor: palette.card }]}
            lightColor={palette.card}
            darkColor={palette.card}
          >
            <Text style={[styles.toastText, { color: palette.tint }]}>{toastMsg}</Text>
            <Pressable onPress={() => setToastMsg(null)} hitSlop={8}>
              <Text style={{ fontWeight: '600', color: palette.muted }}>{ko.common.close}</Text>
            </Pressable>
          </View>
        ) : null}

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
              onPress={() => router.push('/(tabs)/scan' as Href)}
            >
              <Text style={styles.ctaText}>{ko.stack.goScan}</Text>
            </Pressable>
            <Pressable
              style={[styles.ghost, { borderColor: palette.border }]}
              onPress={() => router.push('/(tabs)/search' as Href)}
            >
              <Text style={{ fontWeight: '600' }}>{ko.stack.goSearch}</Text>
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
        onClose={onCloseEdit}
        onStartSwap={onStartSwap}
        postAddMode={afterAddBanner}
        stackItemCount={items.length}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 12,
  },
  toast: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  toastText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    marginTop: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  cta: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  ghost: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  list: {
    paddingBottom: 32,
  },
  sep: {
    height: 10,
  },
  footer: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 16,
    textAlign: 'center',
  },
});
