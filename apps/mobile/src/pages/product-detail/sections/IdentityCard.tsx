import { StyleSheet } from 'react-native';

import type { ProductCore } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { View } from '@/shared/ui/Themed';

import { MetaRow } from './MetaRow';

type Palette = (typeof Colors)['light'];

export function IdentityCard({
  product,
  palette,
}: {
  product: ProductCore;
  palette: Palette;
}) {
  return (
    <View
      style={[styles.card, { borderColor: palette.border }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <MetaRow label={ko.confirm.barcode} value={product.barcode} muted={palette.muted} />
      <MetaRow label={ko.confirm.reportNo} value={product.report_no} muted={palette.muted} />
      {product.brand_name?.trim() ? (
        <MetaRow label={ko.confirm.brand} value={product.brand_name} muted={palette.muted} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
});
