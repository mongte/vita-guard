import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { StackApiError, type StackTodayItem } from '@/entities/stack';
import { useMyStackToday } from '@/features/stack-today';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

import { StackItemRow } from './StackItemRow';

type Props = {
  onItemPress?: (item: StackTodayItem) => void;
  /** Max rows on Home; null = all */
  limit?: number | null;
  onSeeAll?: () => void;
};

/**
 * Home “Today” widget — hydrates exclusively via get_my_stack_today.
 * Intake status is display-only here (check-in mutations land in PR7).
 */
export function TodayWidget({ onItemPress, limit = 5, onSeeAll }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch, isRefetching } = useMyStackToday();

  if (isLoading) {
    return (
      <View style={styles.center} lightColor="transparent" darkColor="transparent">
        <ActivityIndicator color={palette.tint} />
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
      <View style={styles.center} lightColor="transparent" darkColor="transparent">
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

  const items = data ?? [];
  if (items.length === 0) {
    return (
      <View
        style={[styles.emptyCard, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Text style={[styles.emptyTitle]}>{ko.home.todayEmptyTitle}</Text>
        <Text style={[styles.emptyBody, { color: palette.muted }]}>
          {ko.home.todayEmptyBody}
        </Text>
      </View>
    );
  }

  const shown = limit != null ? items.slice(0, limit) : items;
  const hasMore = limit != null && items.length > limit;

  const takenCount = items.filter((i) => i.intake_today?.status === 'taken').length;
  const withTrust = items.filter(
    (i) => i.trust_issues_confirmed.length > 0 || i.trust_issues_possible.length > 0,
  ).length;

  return (
    <View style={styles.wrap} lightColor="transparent" darkColor="transparent">
      <View style={styles.summary} lightColor="transparent" darkColor="transparent">
        <Text style={[styles.summaryText, { color: palette.muted }]}>
          {ko.home.todaySummary(items.length, takenCount)}
        </Text>
        {withTrust > 0 ? (
          <Text style={[styles.summaryText, { color: palette.muted }]}>
            {ko.home.trustSummary(withTrust)}
          </Text>
        ) : null}
        {isRefetching ? (
          <ActivityIndicator color={palette.tint} style={{ marginLeft: 4 }} />
        ) : null}
      </View>

      <View style={styles.list} lightColor="transparent" darkColor="transparent">
        {shown.map((item) => (
          <StackItemRow key={item.stack_item_id} item={item} onPress={onItemPress} />
        ))}
      </View>

      {hasMore && onSeeAll ? (
        <Pressable onPress={onSeeAll} style={styles.seeAll}>
          <Text style={{ color: palette.tint, fontWeight: '600' }}>{ko.home.seeAllStack}</Text>
        </Pressable>
      ) : null}

      <Text style={[styles.footnote, { color: palette.muted }]}>{ko.trust.narrowCopy}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 10,
  },
  status: {
    fontSize: 13,
    textAlign: 'center',
  },
  retry: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  summaryText: {
    fontSize: 13,
  },
  list: {
    gap: 10,
  },
  seeAll: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  footnote: {
    fontSize: 11,
    lineHeight: 15,
  },
});
