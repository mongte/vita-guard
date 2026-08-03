import { StyleSheet } from 'react-native';

import type { TrustIssue } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { Colors } from '@/shared/ui/colors';

type Props = {
  confirmed: TrustIssue[];
  possible: TrustIssue[];
  /** Compact row chips for lists (default true) */
  compact?: boolean;
};

/**
 * Compact tiered Trust chips for stack / Today rows (KD25/KD31).
 * Strong Confirmed; muted Possible. No clinical stop-taking copy.
 */
export function TrustPills({ confirmed, possible, compact = true }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const hasConfirmed = confirmed.length > 0;
  const hasPossible = possible.length > 0;

  if (!hasConfirmed && !hasPossible) {
    return null;
  }

  return (
    <View
      style={[styles.row, compact && styles.rowCompact]}
      lightColor="transparent"
      darkColor="transparent"
    >
      {hasConfirmed ? (
        <View
          style={[styles.pill, styles.pillConfirmed]}
          lightColor="#dcfce7"
          darkColor="#14532d"
        >
          <Text style={styles.pillConfirmedText}>
            {ko.trust.confirmed}
            {confirmed.length > 1 ? ` ${confirmed.length}` : ''}
          </Text>
        </View>
      ) : null}
      {hasPossible ? (
        <View
          style={[styles.pill, styles.pillPossible]}
          lightColor="#f1f5f9"
          darkColor="#334155"
        >
          <Text style={[styles.pillPossibleText, { color: palette.muted }]}>
            {ko.trust.possible}
            {possible.length > 1 ? ` ${possible.length}` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  rowCompact: {
    marginTop: 2,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillConfirmed: {},
  pillConfirmedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
  },
  pillPossible: {},
  pillPossibleText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
