/**
 * Catalog dose timing → schedule defaults (KD-S11 / KD-S15 / KD-S27).
 * Pure TS — relative imports only (no @/, React, expo).
 */

import { findIntervalClashes, type IntervalClash } from './interval-guard';
import { parseTimeParts } from './notification-ids';

export type ParsedScheduleDefault = {
  times: string[]; // normalized "HH:MM:SS"
  days: number[]; // default [0..6]
  presetIds: string[];
  source: 'structured' | 'heuristic' | 'fallback_0900';
  guidanceText: string | null;
  minIntervalHours: number | null;
  clashHints: IntervalClash[];
  frequencyN: number | null;
};

/** Hard ceiling enforced by parser (KD-S11). */
export const MAX_SCHEDULE_TIMES = 6;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const FALLBACK_TIME = '09:00:00';
const LAST_SLOT_CAP_MINUTES = 22 * 60; // 22:00

type MealFlags = {
  morning: boolean;
  noon: boolean;
  evening: boolean;
  bedtime: boolean;
  before_meals: boolean;
  after_meals: boolean;
};

function normalizeText(s: string | null | undefined): string {
  if (s == null) return '';
  return s.replace(/\s+/g, ' ').trim();
}

function minutesToHhmmss(totalMinutes: number): string {
  const wrapped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

function hhmmssToMinutes(t: string): number | null {
  const p = parseTimeParts(t);
  if (!p) return null;
  return p.hour * 60 + p.minute;
}

/** Normalize any accepted time string to HH:MM:SS. */
function toHhmmss(time: string): string | null {
  const p = parseTimeParts(time);
  if (!p) return null;
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:00`;
}

/**
 * Extract frequency N. Ignore pill/capsule counts: `1회 N정|캡슐|알|개`.
 * Patterns: 하루 N회, 1일 N회, 일 N회, N회/일, once/twice/three times.
 */
function extractFrequencyN(...fields: string[]): number | null {
  for (const raw of fields) {
    if (!raw) continue;
    // Strip tablet-count phrases so they never contribute N
    const stripped = raw.replace(/1회\s*\d+\s*(정|캡슐|알|개)/gi, ' ');
    const lower = stripped.toLowerCase();

    const koPatterns: RegExp[] = [
      /하루\s*(\d+)\s*회/,
      /1일\s*(\d+)\s*회/,
      /일\s*(\d+)\s*회/,
      /(\d+)\s*회\s*\/\s*일/,
    ];
    for (const re of koPatterns) {
      const m = stripped.match(re);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n >= 1) return n;
      }
    }

    if (/\bthree\s+times\b/.test(lower) || /\bthrice(?:\s+(?:daily|a\s+day))?\b/.test(lower)) {
      return 3;
    }
    if (/\btwice(?:\s+(?:daily|a\s+day))?\b/.test(lower)) return 2;
    // Require daily cue — bare "once" / "at once" must not match (KD-S15)
    if (/\bonce\s+(?:daily|a\s+day)\b/.test(lower)) return 1;
    if (/\b(\d+)\s*times?\s*(?:a\s*day|daily|per\s*day)\b/.test(lower)) {
      const m = lower.match(/\b(\d+)\s*times?\s*(?:a\s*day|daily|per\s*day)\b/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n >= 1) return n;
      }
    }
  }
  return null;
}

function extractMealFlags(...fields: string[]): MealFlags {
  const joined = fields.filter(Boolean).join(' ');
  const lower = joined.toLowerCase();

  const after_meals =
    /식후/.test(joined) ||
    /after\s*meals?/.test(lower) ||
    /with\s*meals?/.test(lower) ||
    /식사와\s*함께/.test(joined);

  const before_meals =
    /식전/.test(joined) ||
    /before\s*meals?/.test(lower) ||
    /공복/.test(joined);

  const bedtime =
    /취침/.test(joined) ||
    /자기\s*전/.test(joined) ||
    /bedtime/.test(lower) ||
    /at\s*night/.test(lower) ||
    /before\s*bed/.test(lower);

  const morning =
    /아침/.test(joined) || /morning/.test(lower) || /breakfast/.test(lower);

  const noon =
    /점심/.test(joined) || /noon/.test(lower) || /lunch/.test(lower) || /midday/.test(lower);

  const evening =
    /저녁/.test(joined) || /evening/.test(lower) || /dinner/.test(lower);

  return { morning, noon, evening, bedtime, before_meals, after_meals };
}

function flagsToPresetIds(flags: MealFlags): string[] {
  const ids: string[] = [];
  if (flags.morning) ids.push('morning');
  if (flags.noon) ids.push('noon');
  if (flags.evening) ids.push('evening');
  if (flags.bedtime) ids.push('bedtime');
  if (flags.before_meals) ids.push('before_meals');
  if (flags.after_meals) ids.push('after_meals');
  return ids;
}

/** after_meals anchors truncated/padded to N. */
function afterMealAnchors(n: number): string[] {
  const family = ['08:30:00', '13:00:00', '19:30:00'];
  if (n === 1) return ['08:30:00'];
  if (n === 2) return ['08:30:00', '19:30:00'];
  if (n === 3) return family;
  // N≥4: meal set + evening fill toward 21:00
  const out = [...family];
  const fillStarts = [21 * 60, 10 * 60 + 30, 16 * 60]; // 21:00, 10:30, 16:00
  let fi = 0;
  while (out.length < n && fi < fillStarts.length) {
    out.push(minutesToHhmmss(fillStarts[fi]!));
    fi++;
  }
  // still short: even pad from 08:30 → 21:00
  if (out.length < n) {
    return evenAnchors(n, 8 * 60 + 30, 21 * 60);
  }
  return out
    .map((t) => hhmmssToMinutes(t)!)
    .sort((a, b) => a - b)
    .slice(0, n)
    .map(minutesToHhmmss);
}

/** before_meals: 08:00 / 12:00 / 18:00 family. */
function beforeMealAnchors(n: number): string[] {
  if (n === 1) return ['08:00:00'];
  if (n === 2) return ['08:00:00', '18:00:00'];
  if (n === 3) return ['08:00:00', '12:00:00', '18:00:00'];
  return evenAnchors(n, 8 * 60, 20 * 60);
}

/** No meal flag: even-ish day anchors from morning. */
function neutralAnchors(n: number): string[] {
  if (n === 1) return ['09:00:00'];
  if (n === 2) return ['09:00:00', '21:00:00'];
  if (n === 3) return ['09:00:00', '14:00:00', '21:00:00'];
  return evenAnchors(n, 9 * 60, 21 * 60);
}

function evenAnchors(n: number, startMin: number, endMin: number): string[] {
  if (n <= 1) return [minutesToHhmmss(startMin)];
  const step = (endMin - startMin) / (n - 1);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(minutesToHhmmss(Math.round(startMin + step * i)));
  }
  return out;
}

function modifiersOnlyAnchors(flags: MealFlags): string[] | null {
  const times: number[] = [];
  // Preset table: morning 08:30 (after meals) / 09:00; noon 13:00; evening 19:30; bedtime 21:00
  if (flags.morning) times.push(flags.after_meals ? 8 * 60 + 30 : 9 * 60);
  if (flags.noon) times.push(13 * 60);
  if (flags.evening) times.push(19 * 60 + 30);
  if (flags.bedtime) times.push(21 * 60);
  if (times.length === 0) {
    if (flags.after_meals) return ['08:30:00'];
    if (flags.before_meals) return ['08:00:00'];
    return null;
  }
  const unique = [...new Set(times)].sort((a, b) => a - b);
  return unique.map(minutesToHhmmss);
}

function chooseAnchors(n: number | null, flags: MealFlags): string[] | null {
  // Only bedtime + N=1 (or N null with bedtime alone)
  if (flags.bedtime && (n === 1 || (n == null && !flags.morning && !flags.noon && !flags.evening && !flags.after_meals && !flags.before_meals))) {
    if (n == null || n === 1) return ['21:00:00'];
  }

  if (n != null && n >= 1) {
    let times: string[];
    if (flags.after_meals) {
      times = afterMealAnchors(n);
    } else if (flags.before_meals) {
      times = beforeMealAnchors(n);
    } else if (flags.bedtime && n === 1) {
      times = ['21:00:00'];
    } else {
      times = neutralAnchors(n);
    }

    // Conflict: bedtime + N≥2 → keep N-based set, ensure last ≥ 21:00
    if (flags.bedtime && n >= 2) {
      times = ensureLastAtLeast(times, 21 * 60);
    }
    return times;
  }

  // N null — modifiers only
  return modifiersOnlyAnchors(flags);
}

function ensureLastAtLeast(times: string[], minMinutes: number): string[] {
  if (times.length === 0) return [minutesToHhmmss(minMinutes)];
  const mins = times.map((t) => hhmmssToMinutes(t)!);
  if (mins[mins.length - 1]! >= minMinutes) return times;
  mins[mins.length - 1] = minMinutes;
  // keep sorted unique
  const sorted = [...new Set(mins)].sort((a, b) => a - b);
  // if we collapsed, pad last again
  while (sorted.length < times.length) {
    sorted.push(minMinutes);
  }
  return sorted.slice(0, times.length).map(minutesToHhmmss);
}

/**
 * If adjacent gap < minInterval, re-space from first by minIntervalHours.
 * When (n-1)*interval would push past 22:00, even-space first→22:00 to preserve
 * slot count (KD-S11 min(N,6)); residual gaps surface via clashHints — never
 * collapse to identical 22:00 slots that a later dedupe would erase.
 */
function respaceByMinInterval(
  times: string[],
  minIntervalHours: number | null | undefined,
): string[] {
  if (minIntervalHours == null || !(minIntervalHours > 0) || times.length < 2) {
    return times;
  }

  const mins = times
    .map(hhmmssToMinutes)
    .filter((m): m is number => m != null)
    .sort((a, b) => a - b);
  if (mins.length < 2) return times;

  let needsRespace = false;
  for (let i = 1; i < mins.length; i++) {
    if ((mins[i]! - mins[i - 1]!) / 60 < minIntervalHours) {
      needsRespace = true;
      break;
    }
  }
  if (!needsRespace) return mins.map(minutesToHhmmss);

  const step = Math.round(minIntervalHours * 60);
  const first = mins[0]!;
  const n = mins.length;
  const idealLast = first + step * (n - 1);

  if (idealLast <= LAST_SLOT_CAP_MINUTES) {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      out.push(first + step * i);
    }
    return out.map(minutesToHhmmss);
  }

  // Day window cannot hold n slots at full min interval — keep count, even-space.
  return evenAnchors(n, first, LAST_SLOT_CAP_MINUTES);
}

function buildGuidanceText(
  daily: string,
  howTo: string,
  timing: string,
): string | null {
  const parts = [daily, howTo, timing].filter((p) => p.length > 0);
  if (parts.length === 0) return null;
  return parts.join(' · ');
}

export function parseDoseScheduleDefaults(input: {
  dailyDoseText?: string | null;
  howToTakeText?: string | null;
  timingText?: string | null;
  minIntervalHours?: number | null;
  suggestedScheduleTimes?: string[] | null;
}): ParsedScheduleDefault {
  const daily = normalizeText(input.dailyDoseText);
  const howTo = normalizeText(input.howToTakeText);
  const timing = normalizeText(input.timingText);
  const minIntervalHours =
    input.minIntervalHours != null && Number.isFinite(input.minIntervalHours)
      ? input.minIntervalHours
      : null;
  const guidanceText = buildGuidanceText(daily, howTo, timing);

  const frequencyN = extractFrequencyN(daily, howTo, timing);
  const flags = extractMealFlags(daily, howTo, timing);
  const presetIds = flagsToPresetIds(flags);

  // 10. Structured path — skip heuristics when suggested times present
  const suggested = (input.suggestedScheduleTimes ?? [])
    .map((t) => (typeof t === 'string' ? toHhmmss(t) : null))
    .filter((t): t is string => t != null);

  let times: string[];
  let source: ParsedScheduleDefault['source'];

  if (suggested.length > 0) {
    times = suggested;
    source = 'structured';
  } else {
    const anchors = chooseAnchors(frequencyN, flags);
    if (anchors == null || anchors.length === 0) {
      times = [FALLBACK_TIME];
      source = 'fallback_0900';
    } else {
      times = anchors;
      source = 'heuristic';
    }
  }

  // Normalize + chronological sort, then hard-cap by dropping latest extras (§B.3 step 6)
  // before re-space so we never invent >6 then collapse (KD-S11).
  times = times
    .map((t) => toHhmmss(t))
    .filter((t): t is string => t != null);
  {
    const seen = new Set<string>();
    times = times.filter((t) => {
      if (seen.has(t)) return false;
      seen.add(t);
      return true;
    });
  }
  times.sort((a, b) => (hhmmssToMinutes(a) ?? 0) - (hhmmssToMinutes(b) ?? 0));
  times = times.slice(0, MAX_SCHEDULE_TIMES);
  times = respaceByMinInterval(times, minIntervalHours);

  // Re-normalize after re-space (already HH:MM:SS); keep chronological order
  times = times
    .map((t) => toHhmmss(t))
    .filter((t): t is string => t != null);
  {
    const seen = new Set<string>();
    times = times.filter((t) => {
      if (seen.has(t)) return false;
      seen.add(t);
      return true;
    });
  }
  times.sort((a, b) => (hhmmssToMinutes(a) ?? 0) - (hhmmssToMinutes(b) ?? 0));

  if (times.length === 0) {
    times = [FALLBACK_TIME];
    source = 'fallback_0900';
  }

  // If we had N and hard-capped, frequencyN still reflects catalog N
  const clashHints = findIntervalClashes(times, minIntervalHours);

  return {
    times,
    days: [...ALL_DAYS],
    presetIds,
    source,
    guidanceText,
    minIntervalHours,
    clashHints,
    frequencyN,
  };
}
