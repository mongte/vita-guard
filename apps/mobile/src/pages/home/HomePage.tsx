import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import type { StackTodayItem } from '@/entities/stack';
import { useDoseAlarmSync } from '@/features/dose-alarms';
import { EditStackItemSheet } from '@/features/stack-edit';
import { useMyStackToday } from '@/features/stack-today';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { PermissionBanner } from '@/widgets/alarms';
import { TodayWidget } from '@/widgets/today-stack';

/**
 * Home — Today widget from get_my_stack_today + Model A check-in + alarm permission UX.
 */
export function HomePage() {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const [editing, setEditing] = useState<StackTodayItem | null>(null);
  const { permission, ensurePermissionAndSync } = useDoseAlarmSync();
  // Shared query cache with TodayWidget — for KD-S17 soft-cap estimate only.
  const { data: stackToday } = useMyStackToday();
  const stackItemCount = stackToday?.length;

  const onStartSwap = useCallback(() => {
    router.push('/(tabs)/search' as Href);
  }, [router]);

  return (
    <>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{ko.home.title}</Text>
        <Text style={[styles.subtitle, { color: palette.muted }]}>
          {ko.home.subtitle}
        </Text>

        <PermissionBanner
          permission={permission}
          onRequest={() => void ensurePermissionAndSync()}
        />

        <TodayWidget
          onItemPress={setEditing}
          limit={5}
          onSeeAll={() => router.push('/(tabs)/stack' as Href)}
        />

        <Text style={[styles.disclaimer, { color: palette.muted }]}>
          {ko.legal.disclaimerShort}
        </Text>
        <Text style={[styles.disclaimer, { color: palette.muted }]}>
          {ko.alarms.reliabilityCopy}
        </Text>
      </ScrollView>

      <EditStackItemSheet
        visible={editing != null}
        item={editing}
        onClose={() => setEditing(null)}
        onStartSwap={onStartSwap}
        stackItemCount={stackItemCount}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  disclaimer: {
    marginTop: 8,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
});
