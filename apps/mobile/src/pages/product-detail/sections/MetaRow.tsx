import { StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

export function MetaRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: string | null | undefined;
  muted: string;
}) {
  const display = value?.trim() ? value : ko.confirm.notAvailable;
  const empty = !value?.trim();
  return (
    <View style={styles.metaRow} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.metaLabel, { color: muted }]}>{label}</Text>
      <Text style={[styles.metaValue, empty && { color: muted }]}>{display}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  metaRow: {
    gap: 2,
    paddingVertical: 2,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaValue: {
    fontSize: 14,
    lineHeight: 20,
  },
});
