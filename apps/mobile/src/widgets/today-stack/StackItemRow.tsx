import { Pressable, StyleSheet } from 'react-native';

import {
  daysOnStack,
  type StackTodayItem,
} from '@/entities/stack';
import { CheckInActions } from '@/features/check-in';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { TrustPills } from '@/widgets/trust-badge/TrustPills';

type Props = {
  item: StackTodayItem;
  onPress?: (item: StackTodayItem) => void;
  /** Show intake status chip (Home Today) */
  showIntake?: boolean;
  /** Model A check-in actions (always available, including off-schedule days) */
  showCheckIn?: boolean;
};

/**
 * Shared list row for Stack tab + Home Today widget.
 */
export function StackItemRow({
  item,
  onPress,
  showIntake = true,
  showCheckIn = true,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const days = daysOnStack(item.started_at);
  const manufacturer =
    item.product.manufacturer_name?.trim() ||
    item.product.brand_name?.trim() ||
    ko.search.unknownManufacturer;

  const intake = item.intake_today;
  const intakeLabel =
    intake?.status === 'taken'
      ? ko.stack.intakeTaken
      : intake?.status === 'skipped'
        ? ko.stack.intakeSkipped
        : ko.stack.intakeNone;

  const intakeColor =
    intake?.status === 'taken'
      ? palette.tint
      : intake?.status === 'skipped'
        ? palette.muted
        : palette.muted;

  return (
    <Pressable
      onPress={() => onPress?.(item)}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: palette.border,
          backgroundColor: palette.card,
          opacity: pressed && onPress ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.header} lightColor="transparent" darkColor="transparent">
        <View style={styles.titles} lightColor="transparent" darkColor="transparent">
          <Text style={styles.name} numberOfLines={2}>
            {item.product.name}
          </Text>
          <Text style={[styles.manufacturer, { color: palette.muted }]} numberOfLines={1}>
            {manufacturer}
          </Text>
        </View>
        {showIntake ? (
          <View
            style={[styles.intakeChip, { borderColor: intakeColor }]}
            lightColor="transparent"
            darkColor="transparent"
          >
            <Text style={[styles.intakeText, { color: intakeColor }]}>{intakeLabel}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.meta} lightColor="transparent" darkColor="transparent">
        {days != null ? (
          <Text style={[styles.metaText, { color: palette.muted }]}>
            {ko.stack.duration(days)}
          </Text>
        ) : (
          <Text style={[styles.metaText, { color: palette.muted }]}>
            {ko.stack.noStartDate}
          </Text>
        )}
        {item.min_interval_hours != null ? (
          <Text style={[styles.metaText, { color: palette.muted }]}>
            {ko.stack.intervalMeta(item.min_interval_hours)}
          </Text>
        ) : null}
        <Text style={[styles.metaText, { color: palette.muted }]}>
          {item.watch_enabled ? ko.stack.watchOn : ko.stack.watchOff}
        </Text>
      </View>

      <TrustPills
        confirmed={item.trust_issues_confirmed}
        possible={item.trust_issues_possible}
      />

      {showCheckIn ? (
        <View
          // Prevent row onPress when tapping check-in
          onStartShouldSetResponder={() => true}
          lightColor="transparent"
          darkColor="transparent"
        >
          <CheckInActions item={item} compact />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
  },
  manufacturer: {
    fontSize: 13,
  },
  intakeChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  intakeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metaText: {
    fontSize: 12,
  },
});
