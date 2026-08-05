import { StyleSheet } from 'react-native';

import type { DataSource, ProductClaim } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';

type Palette = (typeof Colors)['light'];

export type DataSourceBadgesVariant = 'compact' | 'full';

type Props = {
  sources: DataSource[];
  claims: ProductClaim[];
  palette: Palette;
  /**
   * compact = chips only (summary; PR-V2b).
   * full = chips + ODbL/DSLD long notes (current detail behavior).
   * @default 'full'
   */
  variant?: DataSourceBadgesVariant;
};

/** ODbL / catalog provenance badges (Open Food Facts, MFDS, …). KD-V18. */
export function DataSourceBadges({
  sources,
  claims,
  palette,
  variant = 'full',
}: Props) {
  const systems = new Set<string>();
  for (const s of sources) {
    if (s.source_system) systems.add(s.source_system);
  }
  for (const c of claims) {
    if (c.source_system) systems.add(c.source_system);
  }
  if (systems.size === 0) return null;

  const labels: string[] = [];
  if (systems.has('open_food_facts')) {
    labels.push(ko.product.sourceOpenFoodFactsShort);
  }
  if (systems.has('nih_dsld')) {
    labels.push(ko.product.sourceNihDsldShort);
  }
  if (
    systems.has('mfds_catalog') ||
    systems.has('barcode_map') ||
    systems.has('mfds_issues')
  ) {
    labels.push(ko.product.sourceMfds);
  }
  if (systems.has('manual')) {
    labels.push(ko.product.sourceManual);
  }
  for (const s of systems) {
    if (
      ![
        'open_food_facts',
        'nih_dsld',
        'mfds_catalog',
        'barcode_map',
        'mfds_issues',
        'manual',
      ].includes(s)
    ) {
      labels.push(ko.product.sourceGeneric(s));
    }
  }
  if (labels.length === 0) return null;

  const showLongNotes = variant === 'full';

  return (
    <View style={styles.badgeRow} lightColor="transparent" darkColor="transparent">
      {labels.map((label) => (
        <View
          key={label}
          style={[
            styles.badge,
            {
              borderColor: palette.border,
              backgroundColor: palette.card,
            },
          ]}
        >
          <Text style={[styles.badgeText, { color: palette.muted }]}>{label}</Text>
        </View>
      ))}
      {showLongNotes && systems.has('open_food_facts') ? (
        <Text style={[styles.odblNote, { color: palette.muted }]}>
          {ko.product.sourceOpenFoodFacts}
        </Text>
      ) : null}
      {showLongNotes && systems.has('nih_dsld') ? (
        <Text style={[styles.odblNote, { color: palette.muted }]}>
          {ko.product.sourceNihDsld}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  odblNote: {
    fontSize: 11,
    lineHeight: 15,
    flexBasis: '100%',
  },
});
