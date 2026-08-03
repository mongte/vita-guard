import { Pressable, StyleSheet } from 'react-native';

import type { PendingProduct, PendingStatus } from '@/entities/pending';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  item: PendingProduct;
  onPress?: (item: PendingProduct) => void;
};

export function statusLabel(status: PendingStatus): string {
  switch (status) {
    case 'open':
      return ko.pending.statusOpen;
    case 'cancelled':
      return ko.pending.statusCancelled;
    case 'enriching':
    case 'needs_review':
      return ko.pending.statusProcessing;
    case 'promoted':
      return ko.pending.statusPromoted;
    case 'rejected':
      return ko.pending.statusRejected;
    case 'duplicate':
      return ko.pending.statusDuplicate;
    default:
      return status;
  }
}

export function PendingRow({ item, onPress }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const title =
    item.query_text?.trim() ||
    (item.barcode ? ko.pending.barcodeTitle(item.barcode) : ko.pending.untitled);

  return (
    <Pressable
      onPress={() => onPress?.(item)}
      style={[styles.card, { borderColor: palette.border, backgroundColor: palette.card }]}
      accessibilityRole="button"
    >
      <View style={styles.header} lightColor="transparent" darkColor="transparent">
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.badge, { color: palette.tint }]}>{statusLabel(item.status)}</Text>
      </View>
      {item.barcode && item.query_text ? (
        <Text style={[styles.meta, { color: palette.muted }]}>
          {ko.pending.barcodeLabel}: {item.barcode}
        </Text>
      ) : null}
      {item.photo_path ? (
        <Text style={[styles.meta, { color: palette.muted }]}>{ko.pending.hasPhoto}</Text>
      ) : null}
      {item.created_at ? (
        <Text style={[styles.meta, { color: palette.muted }]}>
          {ko.pending.createdAt(item.created_at.slice(0, 10))}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  badge: {
    fontSize: 12,
    fontWeight: '700',
  },
  meta: {
    fontSize: 12,
    lineHeight: 16,
  },
});
