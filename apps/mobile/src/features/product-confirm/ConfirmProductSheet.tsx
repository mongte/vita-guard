import { useEffect, useMemo, useState } from 'react';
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
  AlarmSchedulePicker,
  findIntervalClashes,
  parseDoseScheduleDefaults,
} from '@/features/dose-alarms';
import {
  useAddToStack,
  useMyStackToday,
  useSwapStackProduct,
} from '@/features/stack-today';
import {
  clearSwapIntent,
  peekSwapIntent,
  setSwapIntent,
  takeSwapIntent,
} from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { alarmFunnel } from '@/shared/observability';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

/**
 * Confirm sheet (KD7 / B.2) — two-step: identity → schedule picker.
 * Step 2 shown for both add and swap (KD-S14). Suppress never exposed (KD-S16).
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
  onSuccess?: (result: {
    mode: 'add' | 'swap';
    stackItemId: string;
    alarmsDisabled: boolean;
  }) => void;
  /** Called when user confirms identity (legacy hook; stack write is handled here). */
  onConfirm?: (candidate: ConfirmCandidate) => void;
};

type Step = 1 | 2;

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

function productKey(c: ConfirmCandidate | null): string {
  if (!c) return '';
  return c.product_id ?? c.id ?? c.barcode ?? c.name ?? '';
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
  /** Soft-cap estimate (KD-S17): post-write active stack size. Cache miss → 1. */
  const { data: stackItems } = useMyStackToday();

  const [step, setStep] = useState<Step>(1);
  const [error, setError] = useState<string | null>(null);
  const [scheduleTimes, setScheduleTimes] = useState<string[]>([]);
  const [scheduleDays, setScheduleDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [alarmsDisabled, setAlarmsDisabled] = useState(false);
  const [guidanceText, setGuidanceText] = useState<string | null>(null);
  const [minIntervalHours, setMinIntervalHours] = useState<number | null>(null);
  const [clashAck, setClashAck] = useState(false);

  // Prefill schedule from catalog parser when sheet opens / product changes (KD-S15).
  useEffect(() => {
    if (!visible || !candidate) return;
    const parsed = parseDoseScheduleDefaults({
      dailyDoseText: candidate.daily_dose_text,
      howToTakeText: candidate.how_to_take_text,
      timingText: candidate.timing_text,
      minIntervalHours: candidate.min_interval_hours,
    });
    setStep(1);
    setError(null);
    setClashAck(false);
    setAlarmsDisabled(false);
    setScheduleTimes(parsed.times);
    setScheduleDays(parsed.days.length ? [...parsed.days] : [0, 1, 2, 3, 4, 5, 6]);
    setGuidanceText(parsed.guidanceText);
    setMinIntervalHours(parsed.minIntervalHours);
    alarmFunnel.defaultsParsed({
      source: parsed.source,
      times_count: parsed.times.length,
      frequency_n: parsed.frequencyN,
    });
    addMutation.reset();
    swapMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when identity opens/changes
  }, [visible, productKey(candidate)]);

  const liveClashes = useMemo(() => {
    if (alarmsDisabled) return [];
    return findIntervalClashes(scheduleTimes, minIntervalHours);
  }, [scheduleTimes, minIntervalHours, alarmsDisabled]);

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
  // Rough multi-item pressure: times×days×count (picker). Add = N+1, swap = N.
  const existingStackCount = stackItems?.length ?? 0;
  const softCapStackItemCount = Math.max(
    1,
    isSwap ? existingStackCount : existingStackCount + 1,
  );

  function goToScheduleStep() {
    setError(null);
    if (!productId) {
      setError(ko.confirm.missingProductId);
      return;
    }
    onConfirm?.(candidate!);
    setStep(2);
  }

  async function handleSave() {
    setError(null);
    const current = candidate;
    if (!current) return;
    if (!productId) {
      setError(ko.confirm.missingProductId);
      return;
    }

    if (!alarmsDisabled) {
      if (scheduleTimes.length === 0) {
        setError(ko.alarms.noTimesSelected);
        return;
      }
      if (scheduleDays.length === 0) {
        setError(ko.alarms.invalidDays);
        return;
      }
      if (liveClashes.length > 0 && !clashAck) {
        const c = liveClashes[0]!;
        setError(
          ko.alarms.intervalClash(c.minIntervalHours, c.earlierTime, c.laterTime),
        );
        setClashAck(true);
        return;
      }
    }

    const schedulePayload = {
      scheduleTimes: alarmsDisabled ? [] : scheduleTimes,
      scheduleDays: alarmsDisabled
        ? []
        : scheduleDays.length
          ? scheduleDays
          : [0, 1, 2, 3, 4, 5, 6],
      alarmsDisabled,
      // Confirm never exposes suppress — always false (KD-S16)
      suppressAlarmsWithinInterval: false,
      minIntervalHours: current.min_interval_hours ?? null,
      intervalGuidanceText: current.timing_text ?? null,
    };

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
          ...schedulePayload,
        });
        alarmFunnel.scheduleConfirmed({
          times_count: alarmsDisabled ? 0 : scheduleTimes.length,
          days_count: alarmsDisabled ? 0 : scheduleDays.length,
          alarms_disabled: alarmsDisabled,
          mode: 'swap',
        });
        if (clashAck && liveClashes.length > 0) {
          alarmFunnel.clashAck();
        }
        onSuccess?.({ mode: 'swap', stackItemId: id, alarmsDisabled });
        onClose();
        return;
      }

      const { id } = await addMutation.mutateAsync({
        productId,
        ...schedulePayload,
      });
      alarmFunnel.scheduleConfirmed({
        times_count: alarmsDisabled ? 0 : scheduleTimes.length,
        days_count: alarmsDisabled ? 0 : scheduleDays.length,
        alarms_disabled: alarmsDisabled,
        mode: 'add',
      });
      if (clashAck && liveClashes.length > 0) {
        alarmFunnel.clashAck();
      }
      onSuccess?.({ mode: 'add', stackItemId: id, alarmsDisabled });
      onClose();
    } catch (e) {
      // Restore swap intent if swap failed after take so user can retry
      if (isSwap && swapIntent && !peekSwapIntent()) {
        setSwapIntent(swapIntent);
      }
      setError(mapConfirmError(e, isSwap ? 'swap' : 'add'));
    }
  }

  function handleClose() {
    if (busy) return;
    setError(null);
    // Do not clear swap intent on dismiss — user may reopen from detail.
    onClose();
  }

  function handleCancelSwap() {
    if (busy) return;
    clearSwapIntent();
    setError(null);
    onClose();
  }

  function handleBack() {
    if (busy) return;
    setError(null);
    setClashAck(false);
    setStep(1);
  }

  const primaryLabel =
    step === 1
      ? ko.confirm.nextSchedule
      : clashAck && liveClashes.length > 0 && !alarmsDisabled
        ? ko.alarms.intervalClashKeep
        : isSwap
          ? ko.confirm.confirmSwap
          : ko.confirm.confirmAdd;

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
            {step === 1
              ? isSwap
                ? ko.confirm.swapTitle
                : ko.confirm.title
              : ko.confirm.scheduleStepTitle}
          </Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>
            {step === 1
              ? isSwap
                ? ko.confirm.swapSubtitle
                : ko.confirm.subtitle
              : ko.confirm.scheduleStepSubtitle}
          </Text>

          {step === 1 && isSwap && swapIntent?.productName ? (
            <Text style={[styles.swapBanner, { color: palette.muted }]}>
              {ko.confirm.swapFrom(swapIntent.productName)}
            </Text>
          ) : null}

          {step === 2 ? (
            <Text style={[styles.modelANote, { color: palette.muted }]}>
              {ko.confirm.multiAlarmModelANote}
            </Text>
          ) : null}

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            bounces={false}
            keyboardShouldPersistTaps="handled"
          >
            {step === 1 ? (
              <>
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
              </>
            ) : (
              <AlarmSchedulePicker
                times={scheduleTimes}
                days={scheduleDays}
                onChangeTimes={(t) => {
                  setScheduleTimes(t);
                  setClashAck(false);
                  setError(null);
                }}
                onChangeDays={(d) => {
                  setScheduleDays(d);
                  setClashAck(false);
                  setError(null);
                }}
                alarmsDisabled={alarmsDisabled}
                onAlarmsDisabledChange={(v) => {
                  setAlarmsDisabled(v);
                  setClashAck(false);
                  setError(null);
                }}
                guidanceText={guidanceText}
                minIntervalHours={minIntervalHours}
                disabled={busy}
                stackItemCount={softCapStackItemCount}
              />
            )}
          </ScrollView>

          {error ? (
            <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>
          ) : null}

          {/* Sticky footer actions (KD-S20) */}
          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            {step === 1 ? (
              <>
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
                  onPress={goToScheduleStep}
                  disabled={busy}
                >
                  <Text style={styles.btnPrimaryText}>{primaryLabel}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
                  onPress={handleBack}
                  disabled={busy}
                >
                  <Text style={{ fontWeight: '600' }}>{ko.confirm.backToIdentity}</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.btn,
                    styles.btnPrimary,
                    { backgroundColor: palette.tint, opacity: busy ? 0.7 : 1 },
                  ]}
                  onPress={() => void handleSave()}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.btnPrimaryText}>{primaryLabel}</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function mapConfirmError(e: unknown, mode: 'add' | 'swap' = 'add'): string {
  if (e instanceof StackApiError) {
    if (e.code === 'already_in_stack') return ko.stack.alreadyInStack;
    if (e.code === 'not_authenticated') return ko.search.loginRequired;
    if (e.code === 'not_configured') return ko.auth.notConfigured;
    if (e.code === 'invalid_product') return ko.stack.invalidProduct;
  }
  return mode === 'swap' ? ko.stack.swapFailed : ko.stack.addFailed;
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
    maxHeight: '90%',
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
  modelANote: {
    fontSize: 12,
    lineHeight: 17,
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingBottom: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 2,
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
    marginTop: 4,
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
