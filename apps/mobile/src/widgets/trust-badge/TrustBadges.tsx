import { Linking, Pressable, StyleSheet } from 'react-native';

import type { TrustIssue } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  confirmed: TrustIssue[];
  possible: TrustIssue[];
  /** Deep-link highlight from Trust push (issueId query). */
  highlightIssueId?: string;
};

/**
 * Tiered Trust UI (KD25/KD31).
 * Confirmed = strong badge; Possible = muted “미확인 가능 매칭”.
 * No medical advice / stop-taking copy.
 */
export function TrustBadges({ confirmed, possible, highlightIssueId }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const hasConfirmed = confirmed.length > 0;
  const hasPossible = possible.length > 0;
  const highlight = highlightIssueId?.trim() || null;

  if (!hasConfirmed && !hasPossible) {
    return (
      <View
        style={[styles.section, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Text style={styles.sectionTitle}>{ko.trust.sectionTitle}</Text>
        <Text style={[styles.muted, { color: palette.muted }]}>
          {ko.trust.noneActive}
        </Text>
        <Text style={[styles.footnote, { color: palette.muted }]}>
          {ko.trust.narrowCopy}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.section, { borderColor: palette.border }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <Text style={styles.sectionTitle}>{ko.trust.sectionTitle}</Text>
      <Text style={[styles.footnote, { color: palette.muted }]}>
        {ko.trust.narrowCopy}
      </Text>

      {hasConfirmed ? (
        <View style={styles.block} lightColor="transparent" darkColor="transparent">
          <View
            style={[styles.badge, styles.badgeConfirmed]}
            lightColor="#dcfce7"
            darkColor="#14532d"
          >
            <Text style={styles.badgeConfirmedText}>{ko.trust.confirmed}</Text>
          </View>
          {confirmed.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              muted={palette.muted}
              tint={palette.tint}
              highlighted={highlight != null && issue.id === highlight}
            />
          ))}
        </View>
      ) : null}

      {hasPossible ? (
        <View style={styles.block} lightColor="transparent" darkColor="transparent">
          <View
            style={[styles.badge, styles.badgePossible]}
            lightColor="#f1f5f9"
            darkColor="#334155"
          >
            <Text style={[styles.badgePossibleText, { color: palette.muted }]}>
              {ko.trust.possible}
            </Text>
          </View>
          <Text style={[styles.possibleCopy, { color: palette.muted }]}>
            {ko.trust.possibleCopy}
          </Text>
          {possible.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              muted={palette.muted}
              tint={palette.tint}
              highlighted={highlight != null && issue.id === highlight}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function issueTypeLabel(issueType: string | null | undefined): string | null {
  if (!issueType) return null;
  const t = issueType.toLowerCase();
  if (t === 'recall') return '회수';
  if (t === 'sales_ban') return '판매중지';
  if (t === 'non_compliance') return '부적합';
  if (t === 'other') return null;
  return issueType;
}

function IssueRow({
  issue,
  muted,
  tint,
  highlighted,
}: {
  issue: TrustIssue;
  muted: string;
  tint: string;
  highlighted?: boolean;
}) {
  const title = issue.title?.trim() || ko.trust.untitledIssue;
  const url = issue.source_url?.trim();
  const typeLabel = issueTypeLabel(issue.issue_type);

  return (
    <View
      style={[
        styles.issue,
        highlighted && styles.issueHighlighted,
        highlighted && { borderColor: tint },
      ]}
      lightColor="transparent"
      darkColor="transparent"
    >
      {highlighted ? (
        <Text style={[styles.highlightLabel, { color: tint }]}>
          {ko.trust.deepLinkHighlight}
        </Text>
      ) : null}
      {typeLabel ? (
        <Text style={[styles.issueType, { color: muted }]}>{typeLabel}</Text>
      ) : null}
      <Text style={styles.issueTitle}>{title}</Text>
      {issue.summary?.trim() ? (
        <Text style={[styles.issueSummary, { color: muted }]} numberOfLines={3}>
          {issue.summary}
        </Text>
      ) : null}
      {url ? (
        <Pressable onPress={() => void Linking.openURL(url)}>
          <Text style={[styles.link, { color: tint }]}>{ko.trust.viewSource}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  muted: {
    fontSize: 13,
    lineHeight: 18,
  },
  footnote: {
    fontSize: 12,
    lineHeight: 17,
  },
  block: {
    gap: 8,
    marginTop: 4,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeConfirmed: {},
  badgeConfirmedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#166534',
  },
  badgePossible: {},
  badgePossibleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  possibleCopy: {
    fontSize: 12,
    lineHeight: 17,
  },
  issue: {
    gap: 4,
    paddingVertical: 4,
  },
  issueHighlighted: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  highlightLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  issueType: {
    fontSize: 11,
    fontWeight: '600',
  },
  issueTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  issueSummary: {
    fontSize: 13,
    lineHeight: 18,
  },
  link: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
});
