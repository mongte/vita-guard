import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import type { ProductCore, ProductMatch } from '@/entities/product';
import { StackApiError } from '@/entities/stack';
import {
  useAddToStack,
  useSwapStackProduct,
} from '@/features/stack-today';
import {
  clearSwapIntent,
  peekSwapIntent,
  setSwapIntent,
  takeSwapIntent,
} from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

/**
 * Confirm sheet (KD7) — mandatory identity fields before stack write.
 * On confirm: insert user_stack_items with started_at + catalog interval copy (KD30),
 * or swap when swap intent is active.
 */

export type ConfirmCandidate = Pick<
  ProductMatch | ProductCore,
  'name' | 'brand_name' | 'manufacturer_name' | 'barcode' | 'report_no'
> & {
  product_id?: string;
  id?: string;
  /** Catalog defaults copied into stack on add */
  min_interval_hours?: number | null;
  timing_text?: string | null;
  daily_dose_text?: string | null;
  how_to_take_text?: string | null;
};

type Props = {
  visible: boolean;
  candidate: ConfirmCandidate | null;
  onClose: () => void;
  /** Called after successful add/swap (optional UI feedback). */
  onSuccess?: (result: { mode: 'add' | 'swap'; stackItemId: string }) => void;
  /** Called when user confirms identity (legacy hook; stack write is handled here). */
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
  onSuccess,
  onConfirm,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const addMutation = useAddToStack();
  const swapMutation = useSwapStackProduct();
  const [error, setError] = useState<string | null>(null);

  if (!candidate) {
    return null;
  }

  const manufacturer =
    candidate.manufacturer_name?.trim() ||
    candidate.brand_name?.trim() ||
    null;

  const productId = candidate.product_id ?? candidate.id ?? null;
  const swapIntent = peekSwapIntent();
  const isSwap = Boolean(swapIntent);
  const busy = addMutation.isPending || swapMutation.isPending;

  async function handleConfirm() {
    setError(null);
    const current = candidate;
    if (!current) return;
    if (!productId) {
      setError(ko.confirm.missingProductId);
      return;
    }

    onConfirm?.(current);

    try {
      if (isSwap && swapIntent) {
        const intent = takeSwapIntent();
        if (!intent) {
          setError(ko.stack.swapFailed);
          return;
        }
        const { id } = await swapMutation.mutateAsync({
          stackItemId: intent.stackItemId,
          newProductId: productId,
          startedAt: intent.startedAt,
          minIntervalHours: current.min_interval_hours ?? null,
          intervalGuidanceText: current.timing_text ?? null,
        });
        onSuccess?.({ mode: 'swap', stackItemId: id });
        onClose();
        return;
      }

      const { id } = await addMutation.mutateAsync({
        productId,
        minIntervalHours: current.min_interval_hours ?? null,
        intervalGuidanceText: current.timing_text ?? null,
      });
      onSuccess?.({ mode: 'add', stackItemId: id });
      onClose();
    } catch (e) {
      // Restore swap intent if swap failed after take so user can retry
      if (isSwap && swapIntent && !peekSwapIntent()) {
        setSwapIntent(swapIntent);
      }
      setError(mapConfirmError(e));
    }
  }

  function handleClose() {
    if (busy) return;
    setError(null);
    // Do not clear swap intent on dismiss — user may reopen from detail.
    // Clear only when user explicitly cancels from confirm with swap banner.
    onClose();
  }

  function handleCancelSwap() {
    clearSwapIntent();
    setError(null);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop} lightColor="rgba(15,23,42,0.45)" darkColor="rgba(0,0,0,0.6)">
        <View
          style={[styles.sheet, { borderColor: palette.border }]}
          lightColor={palette.background}
          darkColor={palette.background}
        >
          <Text style={styles.title}>
            {isSwap ? ko.confirm.swapTitle : ko.confirm.title}
          </Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>
            {isSwap ? ko.confirm.swapSubtitle : ko.confirm.subtitle}
          </Text>

          {isSwap && swapIntent?.productName ? (
            <Text style={[styles.swapBanner, { color: palette.muted }]}>
              {ko.confirm.swapFrom(swapIntent.productName)}
            </Text>
          ) : null}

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

            <Text style={[styles.sectionLabel, { color: palette.muted }]}>
              {ko.confirm.doseSection}
            </Text>
            <Field
              label={ko.product.dailyDose}
              value={candidate.daily_dose_text}
              muted={palette.muted}
            />
            <Field
              label={ko.product.howToTake}
              value={candidate.how_to_take_text}
              muted={palette.muted}
            />
            <Field
              label={ko.product.timing}
              value={candidate.timing_text}
              muted={palette.muted}
            />
            {candidate.min_interval_hours != null ? (
              <Field
                label={ko.product.minInterval}
                value={ko.product.minIntervalValue(candidate.min_interval_hours)}
                muted={palette.muted}
              />
            ) : null}

            {!isSwap ? (
              <>
                <Text style={[styles.sectionLabel, { color: palette.muted }]}>
                  {ko.confirm.alarmSection}
                </Text>
                <Field
                  label={ko.alarms.sectionTitle}
                  value={ko.alarms.defaultScheduleShort}
                  muted={palette.muted}
                />
                <Text style={[styles.alarmHint, { color: palette.muted }]}>
                  {ko.alarms.defaultScheduleNote}
                </Text>
              </>
            ) : null}
          </ScrollView>

          {error ? (
            <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>
          ) : null}

          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            <Pressable
              style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
              onPress={isSwap ? handleCancelSwap : handleClose}
              disabled={busy}
            >
              <Text style={{ fontWeight: '600' }}>{ko.common.cancel}</Text>
            </Pressable>
            <Pressable
              style={[
                styles.btn,
                styles.btnPrimary,
                { backgroundColor: palette.tint, opacity: busy ? 0.7 : 1 },
              ]}
              onPress={() => void handleConfirm()}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnPrimaryText}>
                  {isSwap ? ko.confirm.confirmSwap : ko.confirm.confirmAdd}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function mapConfirmError(e: unknown): string {
  if (e instanceof StackApiError) {
    if (e.code === 'already_in_stack') return ko.stack.alreadyInStack;
    if (e.code === 'not_authenticated') return ko.search.loginRequired;
    if (e.code === 'not_configured') return ko.auth.notConfigured;
    if (e.code === 'invalid_product') return ko.stack.invalidProduct;
  }
  return ko.stack.addFailed;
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
  swapBanner: {
    fontSize: 12,
    lineHeight: 17,
  },
  fields: {
    maxHeight: 340,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 2,
  },
  alarmHint: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
    marginBottom: 4,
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
  error: {
    fontSize: 13,
    lineHeight: 18,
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
    justifyContent: 'center',
    minHeight: 48,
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
