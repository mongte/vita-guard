import { StyleSheet } from 'react-native';

import type { ProductNarrative } from '@/entities/product';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';

type Palette = (typeof Colors)['light'];

export function HeroNarrativeBlock({
  narrative,
  palette,
}: {
  narrative: ProductNarrative;
  palette: Palette;
}) {
  return (
    <View
      style={[styles.heroCard, { borderColor: palette.border, backgroundColor: palette.card }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <Text style={styles.heroText}>{narrative.summary_ko}</Text>
      {narrative.attribution ? (
        <View
          style={[styles.heroAttrChip, { borderColor: palette.border }]}
          lightColor="transparent"
          darkColor="transparent"
        >
          <Text style={[styles.heroAttrText, { color: palette.muted }]}>
            {narrative.attribution}
          </Text>
        </View>
      ) : null}
      {narrative.nonFunctionalNote ? (
        <Text style={[styles.heroNonFunctionalNote, { color: palette.muted }]}>
          {narrative.nonFunctionalNote}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  heroText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  heroAttrChip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroAttrText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroNonFunctionalNote: {
    fontSize: 11,
    lineHeight: 15,
  },
});
