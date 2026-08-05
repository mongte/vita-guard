import { Pressable, StyleSheet } from 'react-native';

import type { ProductViewMode } from '@/features/product-detail';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';

type Palette = (typeof Colors)['light'];

type Props = {
  value: ProductViewMode;
  onChange: (next: ProductViewMode) => void;
  palette: Palette;
};

/**
 * 요약 | 상세 segmented control (KD-V2 / KD-V12 — Pressable, no native dep).
 * A11y: button role + selected state; hit target ≥ 44pt; equal-width cells.
 */
export function ProductViewSegment({ value, onChange, palette }: Props) {
  return (
    <View
      style={[styles.track, { borderColor: palette.border, backgroundColor: palette.card }]}
      lightColor={palette.card}
      darkColor={palette.card}
      accessibilityRole="tablist"
      accessibilityLabel={ko.product.viewSegmentA11y}
    >
      <SegmentCell
        label={ko.product.viewSummary}
        selected={value === 'summary'}
        onPress={() => onChange('summary')}
        palette={palette}
      />
      <SegmentCell
        label={ko.product.viewDetail}
        selected={value === 'detail'}
        onPress={() => onChange('detail')}
        palette={palette}
      />
    </View>
  );
}

function SegmentCell({
  label,
  selected,
  onPress,
  palette,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  palette: Palette;
}) {
  return (
    <Pressable
      style={[
        styles.cell,
        selected && {
          backgroundColor: palette.tint,
          borderColor: palette.tint,
        },
      ]}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
    >
      <Text
        style={[
          styles.cellLabel,
          {
            color: selected ? '#ffffff' : palette.muted,
            fontWeight: selected ? '700' : '600',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  cell: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  cellLabel: {
    fontSize: 14,
  },
});
