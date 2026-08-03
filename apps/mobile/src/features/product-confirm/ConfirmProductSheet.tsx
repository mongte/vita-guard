import { Modal, Pressable, ScrollView, StyleSheet } from 'react-native';

import type { ProductCore, ProductMatch } from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

/**
 * Confirm-sheet field stub (KD7).
 * Mandatory display before stack add: name, brand/manufacturer, barcode, report_no.
 * Actual stack insert lands in PR6 — this only surfaces confirm fields.
 */

export type ConfirmCandidate = Pick<
  ProductMatch | ProductCore,
  'name' | 'brand_name' | 'manufacturer_name' | 'barcode' | 'report_no'
> & { product_id?: string; id?: string };

type Props = {
  visible: boolean;
  candidate: ConfirmCandidate | null;
  onClose: () => void;
  /** Called when user confirms identity (stack add wired later). */
  onConfirm?: (candidate: ConfirmCandidate) => void;
};

function Field({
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
    <View style={styles.field} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.fieldLabel, { color: muted }]}>{label}</Text>
      <Text style={[styles.fieldValue, empty && { color: muted }]}>{display}</Text>
    </View>
  );
}

export function ConfirmProductSheet({
  visible,
  candidate,
  onClose,
  onConfirm,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  if (!candidate) {
    return null;
  }

  const manufacturer =
    candidate.manufacturer_name?.trim() ||
    candidate.brand_name?.trim() ||
    null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop} lightColor="rgba(15,23,42,0.45)" darkColor="rgba(0,0,0,0.6)">
        <View
          style={[styles.sheet, { borderColor: palette.border }]}
          lightColor={palette.background}
          darkColor={palette.background}
        >
          <Text style={styles.title}>{ko.confirm.title}</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>
            {ko.confirm.subtitle}
          </Text>

          <ScrollView style={styles.fields} bounces={false}>
            <Field label={ko.confirm.name} value={candidate.name} muted={palette.muted} />
            <Field
              label={ko.confirm.manufacturer}
              value={manufacturer}
              muted={palette.muted}
            />
            <Field
              label={ko.confirm.brand}
              value={candidate.brand_name}
              muted={palette.muted}
            />
            <Field
              label={ko.confirm.barcode}
              value={candidate.barcode}
              muted={palette.muted}
            />
            <Field
              label={ko.confirm.reportNo}
              value={candidate.report_no}
              muted={palette.muted}
            />
          </ScrollView>

          <Text style={[styles.note, { color: palette.muted }]}>
            {ko.confirm.stackAddLater}
          </Text>

          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            <Pressable
              style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
              onPress={onClose}
            >
              <Text style={{ fontWeight: '600' }}>{ko.common.cancel}</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnPrimary, { backgroundColor: palette.tint }]}
              onPress={() => {
                onConfirm?.(candidate);
                onClose();
              }}
            >
              <Text style={styles.btnPrimaryText}>{ko.confirm.confirm}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: '85%',
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  fields: {
    maxHeight: 280,
  },
  field: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  fieldValue: {
    fontSize: 15,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnGhost: {
    borderWidth: 1,
  },
  btnPrimary: {},
  btnPrimaryText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
