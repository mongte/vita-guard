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
import { findIntervalClashes, parseTimeParts } from '@/features/dose-alarms';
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
};

function timesToInput(times: string[]): string {
  return times
    .map((t) => {
      const p = parseTimeParts(t);
      return p ? `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` : t;
    })
    .join(', ');
}

function parseTimesInput(raw: string): string[] | null {
  const parts = raw
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [];
  const out: string[] = [];
  for (const p of parts) {
    const parsed = parseTimeParts(p);
    if (!parsed) return null;
    out.push(`${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}:00`);
  }
  return out;
}

/**
 * Edit stack defaults: schedule, started_at, min_interval_hours (KD30), suppress, deactivate, swap.
 */
export function EditStackItemSheet({
  visible,
  item,
  onClose,
  onStartSwap,
  postAddMode = false,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const updateMutation = useUpdateStackItem();
  const deactivateMutation = useDeactivateStackItem();

  const [startedAt, setStartedAt] = useState('');
  const [intervalHours, setIntervalHours] = useState('');
  const [guidance, setGuidance] = useState('');
  const [timesInput, setTimesInput] = useState('');
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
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
    setTimesInput(timesToInput(item.schedule_times ?? []));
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

  const liveClashes = useMemo(() => {
    const times = parseTimesInput(timesInput);
    if (!times) return [];
    const hoursRaw = intervalHours.trim();
    const hours = hoursRaw ? Number(hoursRaw) : null;
    return findIntervalClashes(times, hours != null && Number.isFinite(hours) ? hours : null);
  }, [timesInput, intervalHours]);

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

  function toggleDay(d: number) {
    setDays((prev) => {
      if (prev.includes(d)) {
        return prev.filter((x) => x !== d).sort((a, b) => a - b);
      }
      return [...prev, d].sort((a, b) => a - b);
    });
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

      const times = parseTimesInput(timesInput);
      if (times == null) {
        setError(ko.alarms.invalidTimes);
        return;
      }
      if (times.length > 0 && days.length === 0) {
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

      await updateMutation.mutateAsync({
        stackItemId: item!.stack_item_id,
        patch: {
          startedAt: date || null,
          minIntervalHours: hours ?? null,
          intervalGuidanceText: guidance.trim() || null,
          scheduleTimes: times,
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

          <ScrollView style={styles.form} bounces={false} keyboardShouldPersistTaps="handled">
            <FieldLabel muted={palette.muted}>{ko.alarms.scheduleTimes}</FieldLabel>
            <TextInput
              value={timesInput}
              onChangeText={(v) => {
                setTimesInput(v);
                setClashAck(false);
              }}
              placeholder={ko.alarms.scheduleTimesPlaceholder}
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
              {ko.alarms.scheduleTimesHint}
            </Text>

            <FieldLabel muted={palette.muted}>{ko.alarms.scheduleDays}</FieldLabel>
            <View style={styles.days} lightColor="transparent" darkColor="transparent">
              {ko.alarms.dayLabels.map((label, idx) => {
                const on = days.includes(idx);
                return (
                  <Pressable
                    key={label}
                    onPress={() => toggleDay(idx)}
                    disabled={busy}
                    style={[
                      styles.dayChip,
                      {
                        borderColor: palette.border,
                        backgroundColor: on ? palette.tint : palette.card,
                      },
                    ]}
                  >
                    <Text style={{ color: on ? '#fff' : palette.text, fontWeight: '700', fontSize: 12 }}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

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
                <Text style={styles.switchTitle}>{ko.alarms.suppressInterval}</Text>
                <Text style={[styles.hint, { color: palette.muted }]}>
                  {ko.alarms.suppressIntervalHint}
                </Text>
              </View>
              <Switch
                value={suppress}
                onValueChange={setSuppress}
                disabled={busy}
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

            {liveClashes.length > 0 ? (
              <Text style={[styles.clash, { color: palette.danger }]}>
                {ko.alarms.intervalClash(
                  liveClashes[0]!.minIntervalHours,
                  liveClashes[0]!.earlierTime,
                  liveClashes[0]!.laterTime,
                )}
              </Text>
            ) : null}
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
    maxHeight: 360,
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
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 36,
    alignItems: 'center',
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
  clash: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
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
