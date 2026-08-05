import { StyleSheet } from 'react-native';

import type { ConsumerSegment } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';

type Palette = (typeof Colors)['light'];

/** Consumer segment chips near title; pregnancy chip always has adjacent disclaimer (KD-S18). */
export function SegmentChipRow({
  segments,
  palette,
}: {
  segments: ConsumerSegment[];
  palette: Palette;
}) {
  if (segments.length === 0) return null;
  // Local invariant: chip present ⇔ strengthened disclaimer (do not accept external flag).
  const hasPregnancySegment = segments.some((s) => s.id === 'pregnancy_interest');
  return (
    <View style={styles.segmentBlock} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.segmentTitle, { color: palette.muted }]}>
        {ko.product.segmentsTitle}
      </Text>
      <View style={styles.segmentChipRow} lightColor="transparent" darkColor="transparent">
        {segments.map((seg) => {
          const isPregnancy = seg.id === 'pregnancy_interest';
          return (
            <View
              key={seg.id}
              style={[
                styles.segmentChip,
                {
                  borderColor: isPregnancy ? palette.danger : palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            >
              <Text
                style={[
                  styles.segmentChipText,
                  { color: isPregnancy ? palette.danger : palette.text },
                ]}
              >
                {seg.label_ko}
              </Text>
              {isPregnancy ? (
                <Text style={[styles.segmentChipHint, { color: palette.muted }]}>
                  {ko.product.segmentPregnancyChipHint}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {hasPregnancySegment ? (
        <Text style={[styles.segmentPregnancyDisclaimer, { color: palette.danger }]}>
          {ko.product.segmentPregnancyDisclaimer}
        </Text>
      ) : null}
      <Text style={[styles.segmentDisclaimer, { color: palette.muted }]}>
        {ko.product.segmentDisclaimer}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  segmentBlock: {
    gap: 8,
    marginTop: 4,
  },
  segmentTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  segmentChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  segmentChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 2,
  },
  segmentChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentChipHint: {
    fontSize: 10,
    fontWeight: '500',
  },
  segmentPregnancyDisclaimer: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  segmentDisclaimer: {
    fontSize: 11,
    lineHeight: 15,
  },
});
