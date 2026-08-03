import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import type { StackTodayItem } from '@/entities/stack';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

import { useCheckIn, type CheckInAction } from './use-check-in';

type Props = {
  item: StackTodayItem;
  /** Compact row under list item */
  compact?: boolean;
};

/**
 * Model A check-in: taken / skip / undo — always available (even off-schedule days).
 */
export function CheckInActions({ item, compact = false }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { checkIn, isPending } = useCheckIn();
  const status = item.intake_today?.status ?? null;

  async function run(action: CheckInAction) {
    try {
      await checkIn({ stackItemId: item.stack_item_id, action });
    } catch {
      // Parent lists show refreshed error via query; swallow here to keep row stable.
    }
  }

  if (status === 'taken' || status === 'skipped') {
    return (
      <View
        style={[styles.row, compact && styles.rowCompact]}
        lightColor="transparent"
        darkColor="transparent"
      >
        <Text style={[styles.statusLabel, { color: palette.muted }]}>
          {status === 'taken' ? ko.checkIn.markedTaken : ko.checkIn.markedSkipped}
        </Text>
        <Pressable
          onPress={() => void run('undo')}
          disabled={isPending}
          style={[styles.btn, styles.ghost, { borderColor: palette.border, opacity: isPending ? 0.6 : 1 }]}
          hitSlop={6}
        >
          {isPending ? (
            <ActivityIndicator size="small" color={palette.tint} />
          ) : (
            <Text style={styles.btnText}>{ko.checkIn.undo}</Text>
          )}
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[styles.row, compact && styles.rowCompact]}
      lightColor="transparent"
      darkColor="transparent"
    >
      <Pressable
        onPress={() => void run('taken')}
        disabled={isPending}
        style={[
          styles.btn,
          styles.primary,
          { backgroundColor: palette.tint, opacity: isPending ? 0.7 : 1 },
        ]}
        hitSlop={6}
      >
        {isPending ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text style={styles.primaryText}>{ko.checkIn.taken}</Text>
        )}
      </Pressable>
      <Pressable
        onPress={() => void run('skipped')}
        disabled={isPending}
        style={[styles.btn, styles.ghost, { borderColor: palette.border, opacity: isPending ? 0.6 : 1 }]}
        hitSlop={6}
      >
        <Text style={styles.btnText}>{ko.checkIn.skip}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  rowCompact: {
    marginTop: 2,
  },
  statusLabel: {
    fontSize: 12,
    flex: 1,
  },
  btn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
  },
  primary: {},
  primaryText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  ghost: {
    borderWidth: 1,
  },
  btnText: {
    fontWeight: '600',
    fontSize: 13,
  },
});
