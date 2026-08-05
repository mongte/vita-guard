#!/usr/bin/env npx tsx
/**
 * Golden tests for catalog → schedule defaults parser (KD-S11 / KD-S15 / KD-S27).
 * No network. Exit 0 on pass.
 *
 * Real MFDS-like KO samples (comments; exercised via synthetic strings above):
 * - "1일 2회, 1회 2정" + "식후" (chewable calcium)
 * - "1일 1회, 1회 1캡슐" + "식후"
 * - "1일 1회, 1회 1캡슐" + "아침 식후"
 * - "1일 2회, 1회 1정" + "아침·저녁 식후"
 * - "1일 1회, 1회 1포" + "공복 권장"
 */

import {
  MAX_SCHEDULE_TIMES,
  parseDoseScheduleDefaults,
} from '../apps/mobile/src/features/dose-alarms/catalog-schedule-defaults.ts';

let failed = 0;

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

function assertDeepEqual(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    console.error(`FAIL: ${msg}\n  expected: ${e}\n  actual:   ${a}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- constants ---
assert(MAX_SCHEDULE_TIMES === 6, 'MAX_SCHEDULE_TIMES = 6');

// --- Golden: 1일 2회 + 식후 + minInterval 8 ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '1일 2회',
    howToTakeText: null,
    timingText: '식후',
    minIntervalHours: 8,
  });
  assertDeepEqual(r.times, ['08:30:00', '19:30:00'], '1일 2회 + 식후 → after-meal anchors');
  assert(r.frequencyN === 2, '1일 2회 → frequencyN=2');
  assert(r.source === 'heuristic', '1일 2회 + 식후 source=heuristic');
  assert(r.minIntervalHours === 8, 'minIntervalHours passthrough');
  assert(r.clashHints.length === 0, '11h gap ≥ 8 → no clashHints');
  assertDeepEqual(r.days, [0, 1, 2, 3, 4, 5, 6], 'default all days');
  assert(r.presetIds.includes('after_meals'), 'presetIds includes after_meals');
}

// --- Golden: 1일 2회, 1회 2정 + 식후 → 2 slots (ignore tablet count) ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '1일 2회, 1회 2정',
    howToTakeText: '씹어서 섭취',
    timingText: '식후',
    minIntervalHours: 8,
  });
  assert(r.times.length === 2, '1회 2정 ignored → 2 slots not 2정');
  assertDeepEqual(r.times, ['08:30:00', '19:30:00'], '1일 2회 1회 2정 + 식후 anchors');
  assert(r.frequencyN === 2, 'frequencyN=2 despite 2정');
}

// --- Golden: 하루 1회 + 취침전 → 21:00 ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '하루 1회',
    timingText: '취침전',
  });
  assertDeepEqual(r.times, ['21:00:00'], '하루 1회 + 취침전 → 21:00');
  assert(r.frequencyN === 1, '하루 1회 → N=1');
  assert(r.source === 'heuristic', 'bedtime heuristic');
  assert(r.presetIds.includes('bedtime'), 'presetIds includes bedtime');
}

// --- Golden: 하루 3회 empty timing → 3 neutral anchors ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '하루 3회',
    howToTakeText: null,
    timingText: null,
  });
  assertDeepEqual(
    r.times,
    ['09:00:00', '14:00:00', '21:00:00'],
    '하루 3회 empty timing → 3 neutral anchors',
  );
  assert(r.frequencyN === 3, '하루 3회 → N=3');
  assert(r.source === 'heuristic', 'N=3 source=heuristic');
}

// --- Golden: empty → 09:00 fallback ---
{
  const r = parseDoseScheduleDefaults({});
  assertDeepEqual(r.times, ['09:00:00'], 'empty → 09:00:00');
  assert(r.source === 'fallback_0900', 'empty source=fallback_0900');
  assert(r.frequencyN === null, 'empty frequencyN=null');
  assert(r.guidanceText === null, 'empty guidanceText=null');
}

// --- Golden: 하루 5회 → 5 (not soft-capped to 4); 하루 8회 → 6 (hard-cap) ---
{
  const r5 = parseDoseScheduleDefaults({ dailyDoseText: '하루 5회' });
  assert(r5.times.length === 5, '하루 5회 → 5 times (KD-S11 no soft-cap 4)');
  assert(r5.frequencyN === 5, 'frequencyN=5');
  assert(
    r5.times.every((t) => /^\d{2}:\d{2}:\d{2}$/.test(t)),
    'N=5 times normalized HH:MM:SS',
  );

  const r8 = parseDoseScheduleDefaults({ dailyDoseText: '하루 8회' });
  assert(r8.times.length === 6, '하루 8회 → hard-cap 6');
  assert(r8.frequencyN === 8, 'frequencyN still 8 after cap');
  assert(r8.source === 'heuristic', 'N=8 source=heuristic');
}

// --- structured path ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '1일 3회',
    timingText: '식후',
    suggestedScheduleTimes: ['07:00', '15:30:00', '22:00'],
  });
  assertDeepEqual(
    r.times,
    ['07:00:00', '15:30:00', '22:00:00'],
    'suggestedScheduleTimes wins (structured)',
  );
  assert(r.source === 'structured', 'source=structured');
}

// --- structured still hard-capped ---
{
  const r = parseDoseScheduleDefaults({
    suggestedScheduleTimes: [
      '06:00',
      '08:00',
      '10:00',
      '12:00',
      '14:00',
      '16:00',
      '18:00',
      '20:00',
    ],
  });
  assert(r.times.length === 6, 'structured hard-cap 6');
  assertDeepEqual(
    r.times,
    ['06:00:00', '08:00:00', '10:00:00', '12:00:00', '14:00:00', '16:00:00'],
    'structured drops latest extras',
  );
}

// --- structured unsorted input → chronological times ---
{
  const r = parseDoseScheduleDefaults({
    suggestedScheduleTimes: ['22:00', '07:00', '12:00'],
  });
  assertDeepEqual(
    r.times,
    ['07:00:00', '12:00:00', '22:00:00'],
    'unsorted structured → sorted ascending',
  );
  assert(r.source === 'structured', 'unsorted structured still structured');
}

// --- hard-cap drops wall-clock latest, not input-order latest (Issue 6) ---
{
  const r = parseDoseScheduleDefaults({
    suggestedScheduleTimes: [
      '22:00',
      '21:00',
      '20:00',
      '19:00',
      '18:00',
      '17:00',
      '07:00',
      '08:00',
    ],
  });
  assert(r.times.length === 6, 'unsorted >6 structured hard-cap length 6');
  assertDeepEqual(
    r.times,
    ['07:00:00', '08:00:00', '17:00:00', '18:00:00', '19:00:00', '20:00:00'],
    'hard-cap keeps earliest six by wall-clock (drops 21:00, 22:00)',
  );
}

// --- before_meals family ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '1일 3회',
    timingText: '식전',
  });
  assertDeepEqual(
    r.times,
    ['08:00:00', '12:00:00', '18:00:00'],
    '1일 3회 + 식전 → before-meal anchors',
  );
}

// --- EN once daily (requires daily cue) ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: 'once daily',
    timingText: 'after meals',
  });
  assert(r.frequencyN === 1, 'once daily → N=1');
  assertDeepEqual(r.times, ['08:30:00'], 'once + after meals → 08:30');
}

// --- EN "at once" must NOT set frequencyN ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: 'take at once with water',
    timingText: 'after meals',
  });
  assert(r.frequencyN === null, '"at once" → frequencyN=null (not bare once)');
  // modifiers-only after_meals without N → single 08:30 heuristic, not "N=1"
  assertDeepEqual(r.times, ['08:30:00'], 'at once + after meals → modifier-only 08:30');
}

// --- thrice daily ---
{
  const r = parseDoseScheduleDefaults({ dailyDoseText: 'thrice daily' });
  assert(r.frequencyN === 3, 'thrice daily → N=3');
  assert(r.times.length === 3, 'thrice daily → 3 slots');
}

// --- evening modifier alone → 19:30 (preset table) ---
{
  const r = parseDoseScheduleDefaults({ timingText: '저녁' });
  assertDeepEqual(r.times, ['19:30:00'], '저녁 alone → 19:30');
}

// --- bedtime + N≥2 keeps N slots with last ≥ 21:00 ---
{
  const r = parseDoseScheduleDefaults({
    dailyDoseText: '하루 2회',
    timingText: '취침전',
  });
  assert(r.times.length === 2, 'bedtime + N=2 keeps 2 slots');
  const last = r.times[r.times.length - 1]!;
  assert(last >= '21:00:00', `bedtime + N=2 last ≥ 21:00 (got ${last})`);
}

// --- min_interval re-space when anchors too close ---
{
  // Force structured close times with minInterval 6 → should re-space
  const r = parseDoseScheduleDefaults({
    suggestedScheduleTimes: ['09:00:00', '10:00:00'],
    minIntervalHours: 6,
  });
  assertDeepEqual(
    r.times,
    ['09:00:00', '15:00:00'],
    'min_interval re-space from first by 6h',
  );
}

// --- high minInterval preserves min(N,6) slot count (KD-S11) ---
{
  const r6 = parseDoseScheduleDefaults({
    dailyDoseText: '하루 6회',
    minIntervalHours: 6,
  });
  assert(r6.times.length === 6, '하루 6회 + minInterval 6 → still 6 times (no collapse)');
  assert(r6.times[0] === '09:00:00', 'N=6 high interval starts at first anchor');
  assert(r6.times[r6.times.length - 1] === '22:00:00', 'N=6 high interval ends ≤22:00');
  assert(r6.clashHints.length > 0, 'N=6 + 6h cannot fit day → residual clashHints');

  const r8 = parseDoseScheduleDefaults({
    dailyDoseText: '하루 8회',
    minIntervalHours: 4,
  });
  assert(r8.times.length === 6, '하루 8회 + minInterval 4 → hard-cap 6 preserved');
  assert(r8.frequencyN === 8, 'frequencyN still 8');

  const r4 = parseDoseScheduleDefaults({
    dailyDoseText: '하루 4회',
    minIntervalHours: 8,
  });
  assert(r4.times.length === 4, '하루 4회 + minInterval 8 → still 4 times');
}

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log('\nAll catalog-schedule-defaults tests passed.');
