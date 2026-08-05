import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native';

import {
  StackApiError,
  type StackTodayItem,
} from '@/entities/stack';
import {
  AlarmSchedulePicker,
  findIntervalClashes,
  MAX_SCHEDULE_TIMES,
  normalizeScheduleTimes,
} from '@/features/dose-alarms';
import {
  useDeactivateStackItem,
  useUpdateStackItem,
} from '@/features/stack-today';
import { setSwapIntent } from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  visible: boolean;
  item: StackTodayItem | null;
  onClose: () => void;
  /** Navigate to search for product swap */
  onStartSwap?: () => void;
  /** Opened right after scan→confirm add — emphasize alarm schedule */
  postAddMode?: boolean;
  /**
   * Active stack size for KD-S17 weekly soft-cap estimate
   * (`times × days × stackItemCount`). Defaults to 1 when omitted.
   */
  stackItemCount?: number;
};

/**
 * Edit stack defaults: schedule, started_at, min_interval_hours (KD30), suppress, deactivate, swap.
 * Schedule UI uses shared AlarmSchedulePicker (PR-S4 / KD-S16).
 * Empty times (or alarmsDisabled) → schedule_times=[] parity with updateStackItem (no alarms).
 */
export function EditStackItemSheet({
  visible,
  item,
  onClose,
  onStartSwap,
  postAddMode = false,
  stackItemCount,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const updateMutation = useUpdateStackItem();
  const deactivateMutation = useDeactivateStackItem();

  const [startedAt, setStartedAt] = useState('');
  const [intervalHours, setIntervalHours] = useState('');
  const [guidance, setGuidance] = useState('');
  const [times, setTimes] = useState<string[]>([]);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  /** When true, persist empty schedule_times (local times kept for undo UI). */
  const [alarmsDisabled, setAlarmsDisabled] = useState(false);
  const [suppress, setSuppress] = useState(false);
  const [watchEnabled, setWatchEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clashAck, setClashAck] = useState(false);

  useEffect(() => {
    if (!item) return;
    setStartedAt(item.started_at?.slice(0, 10) ?? '');
    setIntervalHours(
      item.min_interval_hours != null ? String(item.min_interval_hours) : '',
    );
    setGuidance(item.interval_guidance_text ?? '');
    // Prefill hard-capped (KD-S11) so legacy >6 rows display/save consistently.
    const initialTimes = normalizeScheduleTimes(
      item.schedule_times ?? [],
      MAX_SCHEDULE_TIMES,
    );
    setTimes(initialTimes);
    // Empty persisted times = no alarms (parity); prefill alarms-off toggle.
    setAlarmsDisabled(initialTimes.length === 0);
    setDays(
      item.schedule_days?.length ? [...item.schedule_days] : [0, 1, 2, 3, 4, 5, 6],
    );
    setSuppress(item.suppress_alarms_within_interval ?? false);
    setWatchEnabled(item.watch_enabled ?? true);
    setError(null);
    setClashAck(false);
    updateMutation.reset();
    deactivateMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset fields when item identity changes
  }, [item?.stack_item_id, visible]);

  const parsedIntervalHours = useMemo(() => {
    const hoursRaw = intervalHours.trim();
    if (!hoursRaw) return null;
    const hours = Number(hoursRaw);
    return Number.isFinite(hours) && hours > 0 ? hours : null;
  }, [intervalHours]);

  const liveClashes = useMemo(() => {
    if (alarmsDisabled || times.length === 0) return [];
    return findIntervalClashes(times, parsedIntervalHours);
  }, [times, parsedIntervalHours, alarmsDisabled]);

  /** Multi-dose (KD-S16): warn that suppress can cancel remaining same-day alarms after taken. */
  const isMultiDose = !alarmsDisabled && times.length > 1;

  if (!item) {
    return null;
  }

  const busy = updateMutation.isPending || deactivateMutation.isPending;
  const productName = item.product.name;

  function parseInterval(): number | null | undefined {
    const t = intervalHours.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error(ko.stack.invalidInterval);
    }
    return n;
  }

  function applyTimes(next: string[]) {
    const capped = normalizeScheduleTimes(next, MAX_SCHEDULE_TIMES);
    setTimes(capped);
    // B.4: empty times = alarms off (clear-all auto-toggles; avoids "pick a time" UX).
    if (capped.length === 0) {
      setAlarmsDisabled(true);
    }
    setClashAck(false);
  }

  async function onSave() {
    setError(null);
    try {
      const hours = parseInterval();
      const date = startedAt.trim();
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        setError(ko.stack.invalidDate);
        return;
      }

      // Empty times or alarmsDisabled → no alarms (updateStackItem parity).
      // Cap again on save (defense-in-depth KD-S11).
      const scheduleTimes = alarmsDisabled
        ? []
        : normalizeScheduleTimes(times, MAX_SCHEDULE_TIMES);
      if (scheduleTimes.length > 0 && days.length === 0) {
        setError(ko.alarms.invalidDays);
        return;
      }

      if (liveClashes.length > 0 && !clashAck) {
        // Picker already surfaces clash via clashHints — avoid duplicate full copy.
        setError(ko.alarms.intervalClashAckHint);
        setClashAck(true);
        return;
      }

      await updateMutation.mutateAsync({
        stackItemId: item!.stack_item_id,
        patch: {
          startedAt: date || null,
          minIntervalHours: hours ?? null,
          intervalGuidanceText: guidance.trim() || null,
          scheduleTimes,
          scheduleDays: days.length > 0 ? days : [0, 1, 2, 3, 4, 5, 6],
          suppressAlarmsWithinInterval: suppress,
          watchEnabled,
        },
      });
      onClose();
    } catch (e) {
      if (e instanceof Error && e.message === ko.stack.invalidInterval) {
        setError(ko.stack.invalidInterval);
        return;
      }
      setError(mapMutError(e));
    }
  }

  async function onDeactivate() {
    setError(null);
    try {
      await deactivateMutation.mutateAsync(item!.stack_item_id);
      onClose();
    } catch (e) {
      setError(mapMutError(e));
    }
  }

  function onSwap() {
    const current = item;
    if (!current) return;
    setSwapIntent({
      stackItemId: current.stack_item_id,
      startedAt: current.started_at,
      productName: current.product.name,
    });
    onClose();
    onStartSwap?.();
  }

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
          <Text style={styles.title}>
            {postAddMode ? ko.stack.editTitleAfterAdd : ko.stack.editTitle}
          </Text>
          <Text style={[styles.subtitle, { color: palette.muted }]} numberOfLines={postAddMode ? 4 : 2}>
            {postAddMode ? ko.stack.editSubtitleAfterAdd : productName}
          </Text>
          {postAddMode ? (
            <Text style={[styles.productLine, { color: palette.text }]} numberOfLines={2}>
              {productName}
            </Text>
          ) : null}

          {item.product.daily_dose_text ||
          item.product.how_to_take_text ||
          item.product.timing_text ? (
            <View
              style={[styles.doseCard, { borderColor: palette.border }]}
              lightColor={palette.card}
              darkColor={palette.card}
            >
              <Text style={[styles.doseTitle, { color: palette.muted }]}>
                {ko.confirm.doseSection}
              </Text>
              {item.product.daily_dose_text ? (
                <Text style={styles.doseLine}>
                  {ko.product.dailyDose}: {item.product.daily_dose_text}
                </Text>
              ) : null}
              {item.product.how_to_take_text ? (
                <Text style={styles.doseLine}>
                  {ko.product.howToTake}: {item.product.how_to_take_text}
                </Text>
              ) : null}
              {item.product.timing_text ? (
                <Text style={styles.doseLine}>
                  {ko.product.timing}: {item.product.timing_text}
                </Text>
              ) : null}
            </View>
          ) : null}

          <ScrollView
            style={styles.form}
            bounces={false}
            keyboardShouldPersistTaps="handled"
          >
            <AlarmSchedulePicker
              times={times}
              days={days}
              onChangeTimes={applyTimes}
              onChangeDays={(next) => {
                setDays(next);
                setClashAck(false);
              }}
              alarmsDisabled={alarmsDisabled}
              onAlarmsDisabledChange={(v) => {
                setAlarmsDisabled(v);
                setClashAck(false);
              }}
              minIntervalHours={parsedIntervalHours}
              clashHints={liveClashes}
              disabled={busy}
              stackItemCount={stackItemCount}
            />

            <FieldLabel muted={palette.muted}>{ko.stack.startedAt}</FieldLabel>
            <TextInput
              value={startedAt}
              onChangeText={setStartedAt}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={palette.muted}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.stack.startedAtHint}
            </Text>

            <FieldLabel muted={palette.muted}>{ko.stack.minInterval}</FieldLabel>
            <TextInput
              value={intervalHours}
              onChangeText={(v) => {
                setIntervalHours(v);
                setClashAck(false);
              }}
              placeholder={ko.stack.minIntervalPlaceholder}
              placeholderTextColor={palette.muted}
              keyboardType="decimal-pad"
              editable={!busy}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.stack.minIntervalHint}
            </Text>

            <FieldLabel muted={palette.muted}>{ko.stack.intervalGuidance}</FieldLabel>
            <TextInput
              value={guidance}
              onChangeText={setGuidance}
              placeholder={ko.stack.intervalGuidancePlaceholder}
              placeholderTextColor={palette.muted}
              editable={!busy}
              multiline
              style={[
                styles.input,
                styles.inputMulti,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />

            <View style={styles.switchRow} lightColor="transparent" darkColor="transparent">
              <View style={styles.switchText} lightColor="transparent" darkColor="transparent">
                <Text
                  style={[
                    styles.switchTitle,
                    alarmsDisabled ? { color: palette.muted } : null,
                  ]}
                >
                  {ko.alarms.suppressInterval}
                </Text>
                <Text style={[styles.hint, { color: palette.muted }]}>
                  {ko.alarms.suppressIntervalHint}
                </Text>
                {isMultiDose ? (
                  <Text style={[styles.multiDoseWarn, { color: palette.danger }]}>
                    {ko.alarms.suppressMultiDoseWarning}
                  </Text>
                ) : null}
              </View>
              <Switch
                value={suppress}
                onValueChange={setSuppress}
                disabled={busy || alarmsDisabled}
                trackColor={{ true: palette.tint }}
              />
            </View>

            <View style={styles.switchRow} lightColor="transparent" darkColor="transparent">
              <View style={styles.switchText} lightColor="transparent" darkColor="transparent">
                <Text style={styles.switchTitle}>{ko.stack.watchEnabled}</Text>
                <Text style={[styles.hint, { color: palette.muted }]}>
                  {ko.stack.watchEnabledHint}
                </Text>
              </View>
              <Switch
                value={watchEnabled}
                onValueChange={setWatchEnabled}
                disabled={busy}
                trackColor={{ true: palette.tint }}
              />
            </View>
          </ScrollView>

          {error ? (
            <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>
          ) : null}

          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            <Pressable
              style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
              onPress={onClose}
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
              onPress={() => void onSave()}
              disabled={busy}
            >
              {busy && updateMutation.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnPrimaryText}>
                  {clashAck && liveClashes.length > 0
                    ? ko.alarms.intervalClashKeep
                    : ko.stack.save}
                </Text>
              )}
            </Pressable>
          </View>

          <Pressable
            style={[styles.secondaryBtn, { borderColor: palette.border }]}
            onPress={onSwap}
            disabled={busy}
          >
            <Text style={{ fontWeight: '600' }}>{ko.stack.swapProduct}</Text>
          </Pressable>

          <Pressable
            style={[styles.dangerBtn]}
            onPress={() => void onDeactivate()}
            disabled={busy}
          >
            {deactivateMutation.isPending ? (
              <ActivityIndicator color={palette.danger} />
            ) : (
              <Text style={{ fontWeight: '600', color: palette.danger }}>
                {ko.stack.deactivate}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function FieldLabel({
  children,
  muted,
}: {
  children: string;
  muted: string;
}) {
  return <Text style={[styles.label, { color: muted }]}>{children}</Text>;
}

function mapMutError(e: unknown): string {
  if (e instanceof StackApiError) {
    if (e.code === 'not_authenticated') return ko.search.loginRequired;
    if (e.code === 'not_configured') return ko.auth.notConfigured;
    if (e.code === 'already_in_stack') return ko.stack.alreadyInStack;
  }
  return ko.stack.saveFailed;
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
    maxHeight: '92%',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginBottom: 4,
    lineHeight: 18,
  },
  productLine: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  doseCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
    marginBottom: 4,
  },
  doseTitle: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  doseLine: {
    fontSize: 13,
    lineHeight: 18,
  },
  form: {
    // Taller than free-text era (360) so picker + suppress stay reachable on small phones.
    maxHeight: 520,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputMulti: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  hint: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  multiDoseWarn: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 6,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
  },
  switchText: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  error: {
    fontSize: 13,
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
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
});
