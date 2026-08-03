import { Pressable, StyleSheet } from 'react-native';

import type { ProductMatch } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  item: ProductMatch;
  onPress: (item: ProductMatch) => void;
};

function manufacturerLabel(item: ProductMatch): string {
  return (
    item.manufacturer_name?.trim() ||
    item.brand_name?.trim() ||
    ko.search.unknownManufacturer
  );
}

export function ProductResultRow({ item, onPress }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(item)}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: palette.border,
          backgroundColor: palette.card,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.textCol} lightColor="transparent" darkColor="transparent">
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        <Text style={[styles.meta, { color: palette.muted }]} numberOfLines={1}>
          {manufacturerLabel(item)}
        </Text>
      </View>
      <Text style={[styles.chevron, { color: palette.muted }]}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  textCol: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
  },
  meta: {
    fontSize: 13,
  },
  chevron: {
    fontSize: 22,
    fontWeight: '300',
    paddingLeft: 4,
  },
});
