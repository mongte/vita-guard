import { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native';

import { ko } from '@/shared/i18n/ko';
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

/** Soft prefer ≤4 (KD-S11) — picker UX only; hard max remains MAX_SCHEDULE_TIMES. */
export const SOFT_PREFER_TIMES = 4;

export type AlarmSchedulePickerProps = {
  times: string[]; // HH:MM:SS selected
  days: number[]; // 0-6
  onChangeTimes: (times: string[]) => void;
  onChangeDays: (days: number[]) => void;
  alarmsDisabled?: boolean;
  onAlarmsDisabledChange?: (v: boolean) => void;
  guidanceText?: string | null;
  clashHints?: IntervalClash[];
  minIntervalHours?: number | null;
  /** Hard max; default MAX_SCHEDULE_TIMES (6). Soft prefer ≤4 is UX nudge only. */
  maxTimes?: number;
  /** Disable interactive controls (parent save busy, etc.). */
  disabled?: boolean;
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
}: AlarmSchedulePickerProps) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const [customRaw, setCustomRaw] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const hardMax = Math.max(1, Math.min(maxTimes, MAX_SCHEDULE_TIMES));
  const normalizedTimes = useMemo(() => sortAndDedupeTimes(times), [times]);
  const atHardMax = normalizedTimes.length >= hardMax;
  const atSoftPrefer = normalizedTimes.length >= SOFT_PREFER_TIMES;

  const liveClashes = useMemo(() => {
    if (clashHints != null) return clashHints;
    return findIntervalClashes(normalizedTimes, minIntervalHours);
  }, [clashHints, normalizedTimes, minIntervalHours]);

  const weeklyProjected = normalizedTimes.length * days.length;
  const showWeeklySoftCap =
    !alarmsDisabled && weeklyProjected > IOS_PENDING_SOFT_CAP;

  const controlsDisabled = disabled || alarmsDisabled;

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
    if (controlsDisabled) return;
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

  function toggleDay(d: number) {
    if (controlsDisabled) return;
    if (days.includes(d)) {
      onChangeDays(days.filter((x) => x !== d).sort((a, b) => a - b));
    } else {
      onChangeDays([...days, d].sort((a, b) => a - b));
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
          return (
            <Pressable
              key={preset.id}
              onPress={() => togglePreset(preset.time)}
              disabled={controlsDisabled}
              style={[
                styles.chip,
                {
                  borderColor: palette.border,
                  backgroundColor: on ? palette.tint : palette.card,
                  opacity: controlsDisabled || hardDim ? 0.45 : softDim ? 0.75 : 1,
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
      {normalizedTimes.length === 0 ? (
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
              style={[
                styles.chip,
                {
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                  opacity: controlsDisabled ? 0.45 : 1,
                },
              ]}
              accessibilityLabel={`${displayHhmm(t)}, ${ko.alarms.removeTime}`}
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
          disabled={controlsDisabled}
          style={[
            styles.addBtn,
            {
              backgroundColor: palette.tint,
              opacity: controlsDisabled ? 0.5 : 1,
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
          const on = days.includes(idx);
          return (
            <Pressable
              key={label}
              onPress={() => toggleDay(idx)}
              disabled={controlsDisabled}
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
