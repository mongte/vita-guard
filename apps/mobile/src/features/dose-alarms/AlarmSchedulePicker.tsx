import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { alarmFunnel } from '@/shared/observability';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

import { MAX_SCHEDULE_TIMES } from './catalog-schedule-defaults';
import {
  findIntervalClashes,
  type IntervalClash,
} from './interval-guard';
import { IOS_PENDING_SOFT_CAP, parseTimeParts } from './notification-ids';

/** Design §B.4 preset wall-clock anchors (device local). */
export const SCHEDULE_PRESETS = [
  { id: 'morning', time: '08:30:00' },
  { id: 'noon', time: '13:00:00' },
  { id: 'evening', time: '19:30:00' },
  { id: 'night', time: '21:00:00' },
] as const;

export type SchedulePresetId = (typeof SCHEDULE_PRESETS)[number]['id'];

/** Weekday index: JS getDay() style 0=Sun … 6=Sat. */
export type ScheduleDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Soft prefer ≤4 (KD-S11) — picker UX only; hard max remains MAX_SCHEDULE_TIMES. */
export const SOFT_PREFER_TIMES = 4;

export type AlarmSchedulePickerProps = {
  times: string[]; // HH:MM:SS selected; display/commit capped at hard max
  /**
   * Days 0–6 (Sun–Sat). Values outside 0–6 are ignored for UI and weekly estimate.
   * Prefer `ScheduleDay[]` at call sites.
   */
  days: number[];
  onChangeTimes: (times: string[]) => void;
  onChangeDays: (days: number[]) => void;
  alarmsDisabled?: boolean;
  /**
   * Parent owns KD-S13 write contract: on `true`, persist `scheduleTimes: []`
   * (may keep local times for undo UI). Picker does not clear times/days.
   */
  onAlarmsDisabledChange?: (v: boolean) => void;
  guidanceText?: string | null;
  clashHints?: IntervalClash[];
  minIntervalHours?: number | null;
  /** Hard max; default MAX_SCHEDULE_TIMES (6). Soft prefer ≤4 is UX nudge only. */
  maxTimes?: number;
  /** Disable interactive controls (parent save busy, etc.). */
  disabled?: boolean;
  /**
   * Optional multi-item weekly slot estimate (KD-S17). When set, used instead of
   * `times × days × stackItemCount` for the soft-cap warning.
   */
  weeklySlotEstimate?: number | null;
  /** Multiplies times×days for soft-cap when `weeklySlotEstimate` omitted (default 1). */
  stackItemCount?: number;
};

function normalizeHhmmss(raw: string): string | null {
  const p = parseTimeParts(raw);
  if (!p) return null;
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:00`;
}

function timeSortKey(t: string): number {
  const p = parseTimeParts(t);
  if (!p) return Number.MAX_SAFE_INTEGER;
  return p.hour * 60 + p.minute;
}

function sortAndDedupeTimes(times: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of times) {
    const n = normalizeHhmmss(t);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out.sort((a, b) => timeSortKey(a) - timeSortKey(b));
}

/** Clamp maxTimes to a finite integer in [1, MAX_SCHEDULE_TIMES]. */
function resolveHardMax(maxTimes: number | undefined): number {
  const raw =
    maxTimes != null && Number.isFinite(maxTimes) && maxTimes > 0
      ? Math.floor(maxTimes)
      : MAX_SCHEDULE_TIMES;
  return Math.max(1, Math.min(raw, MAX_SCHEDULE_TIMES));
}

/**
 * Normalize wall-clock times to unique sorted HH:MM:SS, hard-capped (KD-S11).
 * Shared by picker commits and edit/confirm prefill/save paths.
 */
export function normalizeScheduleTimes(
  times: string[],
  maxTimes: number = MAX_SCHEDULE_TIMES,
): string[] {
  return sortAndDedupeTimes(times).slice(0, resolveHardMax(maxTimes));
}

/** Keep only integer day indices 0–6, sorted unique. */
function normalizeDays(days: number[]): ScheduleDay[] {
  const seen = new Set<ScheduleDay>();
  const out: ScheduleDay[] = [];
  for (const d of days) {
    if (!Number.isInteger(d) || d < 0 || d > 6) continue;
    const day = d as ScheduleDay;
    if (seen.has(day)) continue;
    seen.add(day);
    out.push(day);
  }
  return out.sort((a, b) => a - b);
}

function displayHhmm(t: string): string {
  const p = parseTimeParts(t);
  if (!p) return t;
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

function presetLabel(id: SchedulePresetId): string {
  switch (id) {
    case 'morning':
      return ko.alarms.presetMorning;
    case 'noon':
      return ko.alarms.presetNoon;
    case 'evening':
      return ko.alarms.presetEvening;
    case 'night':
      return ko.alarms.presetNight;
  }
}

/**
 * Multi-select schedule picker (§B.4 / KD-S11 / KD-S17).
 * Controlled component — parent owns times/days and write contract (PR-S3).
 * Clash ack / save gating stays in parent (Edit/Confirm sheets).
 */
export function AlarmSchedulePicker({
  times,
  days,
  onChangeTimes,
  onChangeDays,
  alarmsDisabled = false,
  onAlarmsDisabledChange,
  guidanceText,
  clashHints,
  minIntervalHours,
  maxTimes = MAX_SCHEDULE_TIMES,
  disabled = false,
  weeklySlotEstimate,
  stackItemCount = 1,
}: AlarmSchedulePickerProps) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const [customRaw, setCustomRaw] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const hardMax = resolveHardMax(maxTimes);
  // Display self-caps at hard max even if parent props temporarily exceed it.
  const normalizedTimes = useMemo(
    () => sortAndDedupeTimes(times).slice(0, hardMax),
    [times, hardMax],
  );
  const normalizedDays = useMemo(() => normalizeDays(days), [days]);
  const atHardMax = normalizedTimes.length >= hardMax;
  const atSoftPrefer = normalizedTimes.length >= SOFT_PREFER_TIMES;

  const liveClashes = useMemo(() => {
    if (clashHints != null) return clashHints;
    return findIntervalClashes(normalizedTimes, minIntervalHours);
  }, [clashHints, normalizedTimes, minIntervalHours]);

  const itemCount =
    Number.isFinite(stackItemCount) && stackItemCount > 0
      ? Math.floor(stackItemCount)
      : 1;
  const weeklyProjected =
    weeklySlotEstimate != null && Number.isFinite(weeklySlotEstimate)
      ? weeklySlotEstimate
      : normalizedTimes.length * normalizedDays.length * itemCount;
  const showWeeklySoftCap =
    !alarmsDisabled && weeklyProjected > IOS_PENDING_SOFT_CAP;

  // Emit soft-cap once per rising edge (KD-S17 observability).
  const wasSoftCapRef = useRef(false);
  useEffect(() => {
    if (showWeeklySoftCap && !wasSoftCapRef.current) {
      alarmFunnel.softCapWarning({ projected_weekly: weeklyProjected });
    }
    wasSoftCapRef.current = showWeeklySoftCap;
  }, [showWeeklySoftCap, weeklyProjected]);

  const controlsDisabled = disabled || alarmsDisabled;
  const addDisabled = controlsDisabled || atHardMax;

  function commitTimes(next: string[]) {
    const sorted = sortAndDedupeTimes(next).slice(0, hardMax);
    onChangeTimes(sorted);
  }

  function togglePreset(presetTime: string) {
    if (controlsDisabled) return;
    setLocalError(null);
    const on = normalizedTimes.includes(presetTime);
    if (on) {
      commitTimes(normalizedTimes.filter((t) => t !== presetTime));
      return;
    }
    if (atHardMax) {
      setLocalError(ko.alarms.hardMaxTimes(hardMax));
      return;
    }
    // Soft prefer ≤4: allow add up to hard max with nudge (message shown below).
    commitTimes([...normalizedTimes, presetTime]);
  }

  function removeTime(t: string) {
    if (controlsDisabled) return;
    setLocalError(null);
    commitTimes(normalizedTimes.filter((x) => x !== t));
  }

  function addCustomTime() {
    if (addDisabled) return;
    setLocalError(null);
    const n = normalizeHhmmss(customRaw);
    if (!n) {
      setLocalError(ko.alarms.invalidTimes);
      return;
    }
    if (normalizedTimes.includes(n)) {
      setCustomRaw('');
      return;
    }
    if (atHardMax) {
      setLocalError(ko.alarms.hardMaxTimes(hardMax));
      return;
    }
    commitTimes([...normalizedTimes, n]);
    setCustomRaw('');
  }

  function toggleDay(d: ScheduleDay) {
    if (controlsDisabled) return;
    if (normalizedDays.includes(d)) {
      onChangeDays(normalizedDays.filter((x) => x !== d));
    } else {
      onChangeDays(normalizeDays([...normalizedDays, d]));
    }
  }

  return (
    <View style={styles.root} lightColor="transparent" darkColor="transparent">
      {onAlarmsDisabledChange ? (
        <View style={styles.switchRow} lightColor="transparent" darkColor="transparent">
          <View style={styles.switchText} lightColor="transparent" darkColor="transparent">
            <Text style={styles.switchTitle}>{ko.alarms.alarmsDisabled}</Text>
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.alarms.alarmsDisabledHint}
            </Text>
          </View>
          <Switch
            value={alarmsDisabled}
            onValueChange={(v) => {
              setLocalError(null);
              onAlarmsDisabledChange(v);
            }}
            disabled={disabled}
            trackColor={{ true: palette.tint }}
            accessibilityLabel={ko.alarms.alarmsDisabled}
            accessibilityState={{ checked: alarmsDisabled, disabled }}
          />
        </View>
      ) : null}

      {guidanceText?.trim() ? (
        <View
          style={[styles.guidanceCard, { borderColor: palette.border }]}
          lightColor={palette.card}
          darkColor={palette.card}
        >
          <Text style={[styles.guidanceLabel, { color: palette.muted }]}>
            {ko.alarms.guidanceLabel}
          </Text>
          <Text style={styles.guidanceBody}>{guidanceText.trim()}</Text>
        </View>
      ) : null}

      <Text style={[styles.label, { color: palette.muted }]}>
        {ko.alarms.presetSection}
      </Text>
      <View style={styles.chips} lightColor="transparent" darkColor="transparent">
        {SCHEDULE_PRESETS.map((preset) => {
          const on = normalizedTimes.includes(preset.time);
          // Soft prefer: at ≥4, unselected chips stay tappable (allow up to 6) but look muted.
          const softDim = !on && atSoftPrefer && !atHardMax;
          const hardDim = !on && atHardMax;
          const chipDisabled = controlsDisabled || hardDim;
          return (
            <Pressable
              key={preset.id}
              onPress={() => togglePreset(preset.time)}
              disabled={chipDisabled}
              accessibilityRole="button"
              accessibilityLabel={presetLabel(preset.id)}
              accessibilityState={{ selected: on, disabled: chipDisabled }}
              style={[
                styles.chip,
                {
                  borderColor: palette.border,
                  backgroundColor: on ? palette.tint : palette.card,
                  opacity: chipDisabled ? 0.45 : softDim ? 0.75 : 1,
                },
              ]}
            >
              <Text
                style={{
                  color: on ? '#fff' : palette.text,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {presetLabel(preset.id)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {atSoftPrefer && !alarmsDisabled ? (
        <Text style={[styles.nudge, { color: palette.muted }]}>
          {ko.alarms.softPreferFour}
        </Text>
      ) : null}

      <Text style={[styles.label, { color: palette.muted }]}>
        {ko.alarms.selectedTimes}
      </Text>
      {/* When alarms off, show empty copy even if parent kept times for undo (KD-S13). */}
      {alarmsDisabled || normalizedTimes.length === 0 ? (
        <Text style={[styles.hint, { color: palette.muted }]}>
          {alarmsDisabled ? ko.alarms.alarmsDisabledEmpty : ko.alarms.noTimesSelected}
        </Text>
      ) : (
        <View style={styles.chips} lightColor="transparent" darkColor="transparent">
          {normalizedTimes.map((t) => (
            <Pressable
              key={t}
              onPress={() => removeTime(t)}
              disabled={controlsDisabled}
              accessibilityRole="button"
              accessibilityLabel={`${displayHhmm(t)}, ${ko.alarms.removeTime}`}
              accessibilityState={{ disabled: controlsDisabled }}
              style={[
                styles.chip,
                {
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                  opacity: controlsDisabled ? 0.45 : 1,
                },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '600', fontSize: 12 }}>
                {displayHhmm(t)} ×
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <Text style={[styles.label, { color: palette.muted }]}>
        {ko.alarms.customTime}
      </Text>
      <View style={styles.customRow} lightColor="transparent" darkColor="transparent">
        <TextInput
          value={customRaw}
          onChangeText={(v) => {
            setCustomRaw(v);
            setLocalError(null);
          }}
          placeholder={ko.alarms.customTimePlaceholder}
          placeholderTextColor={palette.muted}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!controlsDisabled}
          keyboardType="numbers-and-punctuation"
          onSubmitEditing={() => addCustomTime()}
          accessibilityLabel={ko.alarms.customTime}
          style={[
            styles.input,
            styles.customInput,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.card,
              opacity: controlsDisabled ? 0.5 : 1,
            },
          ]}
        />
        <Pressable
          onPress={addCustomTime}
          disabled={addDisabled}
          accessibilityRole="button"
          accessibilityLabel={ko.alarms.addCustomTime}
          accessibilityState={{ disabled: addDisabled }}
          style={[
            styles.addBtn,
            {
              backgroundColor: palette.tint,
              opacity: addDisabled ? 0.5 : 1,
            },
          ]}
        >
          <Text style={styles.addBtnText}>{ko.alarms.addCustomTime}</Text>
        </Pressable>
      </View>

      <Text style={[styles.label, { color: palette.muted }]}>
        {ko.alarms.scheduleDays}
      </Text>
      <View style={styles.chips} lightColor="transparent" darkColor="transparent">
        {ko.alarms.dayLabels.map((label, idx) => {
          const day = idx as ScheduleDay;
          const on = normalizedDays.includes(day);
          return (
            <Pressable
              key={label}
              onPress={() => toggleDay(day)}
              disabled={controlsDisabled}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: on, disabled: controlsDisabled }}
              style={[
                styles.dayChip,
                {
                  borderColor: palette.border,
                  backgroundColor: on ? palette.tint : palette.card,
                  opacity: controlsDisabled ? 0.45 : 1,
                },
              ]}
            >
              <Text
                style={{
                  color: on ? '#fff' : palette.text,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {liveClashes.length > 0 && !alarmsDisabled ? (
        <Text style={[styles.clash, { color: palette.danger }]}>
          {ko.alarms.intervalClash(
            liveClashes[0]!.minIntervalHours,
            liveClashes[0]!.earlierTime,
            liveClashes[0]!.laterTime,
          )}
          {liveClashes.length > 1
            ? ` (+${liveClashes.length - 1})`
            : ''}
        </Text>
      ) : null}

      {showWeeklySoftCap ? (
        <Text style={[styles.nudge, { color: palette.danger }]}>
          {ko.alarms.weeklySoftCapWarning(weeklyProjected)}
        </Text>
      ) : null}

      {localError ? (
        <Text style={[styles.error, { color: palette.danger }]}>{localError}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 4,
  },
  hint: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  nudge: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 6,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  dayChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 36,
    alignItems: 'center',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  customInput: {
    flex: 1,
  },
  addBtn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  addBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    marginBottom: 4,
  },
  switchText: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  guidanceCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
    marginTop: 8,
  },
  guidanceLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  guidanceBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  clash: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
  error: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
  },
});
