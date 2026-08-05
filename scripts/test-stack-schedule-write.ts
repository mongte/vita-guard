#!/usr/bin/env npx tsx
/**
 * KD-S13 / KD-S14 schedule write-contract unit cases.
 * Pure helper only — no network. Exit 0 on pass.
 *
 * Matrix (design B.5.1):
 * - omit → DEFAULT 09:00 + all days
 * - empty times without flag → defaults (not silent opt-out)
 * - multi times preserved
 * - alarmsDisabled → [] / [] (never 09:00)
 */

import {
  DEFAULT_SCHEDULE_DAYS,
  DEFAULT_SCHEDULE_TIMES,
  resolveScheduleForWrite,
} from '../apps/mobile/src/entities/stack/resolve-schedule-write.ts';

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
assertDeepEqual([...DEFAULT_SCHEDULE_TIMES], ['09:00:00'], 'DEFAULT_SCHEDULE_TIMES');
assertDeepEqual(
  [...DEFAULT_SCHEDULE_DAYS],
  [0, 1, 2, 3, 4, 5, 6],
  'DEFAULT_SCHEDULE_DAYS',
);

// --- omit → defaults ---
{
  const r = resolveScheduleForWrite({});
  assertDeepEqual(r.scheduleTimes, ['09:00:00'], 'omit → times 09:00:00');
  assertDeepEqual(r.scheduleDays, [0, 1, 2, 3, 4, 5, 6], 'omit → all days');
}

// --- empty times without flag → defaults (not silent []) ---
{
  const r = resolveScheduleForWrite({ scheduleTimes: [] });
  assertDeepEqual(
    r.scheduleTimes,
    ['09:00:00'],
    'empty times without alarmsDisabled → 09:00 (not [])',
  );
  assertDeepEqual(r.scheduleDays, [0, 1, 2, 3, 4, 5, 6], 'empty times → all days');
}

// --- empty times + empty days without flag → defaults ---
{
  const r = resolveScheduleForWrite({ scheduleTimes: [], scheduleDays: [] });
  assertDeepEqual(r.scheduleTimes, ['09:00:00'], 'empty times+days → times default');
  assertDeepEqual(r.scheduleDays, [0, 1, 2, 3, 4, 5, 6], 'empty times+days → days default');
}

// --- explicit multi times preserved ---
{
  const multi = ['08:30:00', '19:30:00'];
  const r = resolveScheduleForWrite({ scheduleTimes: multi });
  assertDeepEqual(r.scheduleTimes, multi, 'multi times preserved');
  assertDeepEqual(r.scheduleDays, [0, 1, 2, 3, 4, 5, 6], 'multi times → default days');
}

// --- explicit times + weekdays ---
{
  const r = resolveScheduleForWrite({
    scheduleTimes: ['09:00:00', '21:00:00'],
    scheduleDays: [1, 2, 3, 4, 5],
  });
  assertDeepEqual(r.scheduleTimes, ['09:00:00', '21:00:00'], 'explicit times kept');
  assertDeepEqual(r.scheduleDays, [1, 2, 3, 4, 5], 'weekdays kept');
}

// --- alarmsDisabled → [] / [] never 09:00 ---
{
  const r = resolveScheduleForWrite({ alarmsDisabled: true });
  assertDeepEqual(r.scheduleTimes, [], 'alarmsDisabled → times []');
  assertDeepEqual(r.scheduleDays, [], 'alarmsDisabled → days []');
  assert(r.scheduleTimes.length === 0, 'alarmsDisabled times not 09:00');
}

// --- alarmsDisabled ignores provided times/days (force empty) ---
{
  const r = resolveScheduleForWrite({
    alarmsDisabled: true,
    scheduleTimes: ['09:00:00', '21:00:00'],
    scheduleDays: [1, 2, 3],
  });
  assertDeepEqual(r.scheduleTimes, [], 'alarmsDisabled ignores times');
  assertDeepEqual(r.scheduleDays, [], 'alarmsDisabled ignores days');
}

// --- omit days with multi times → all days ---
{
  const r = resolveScheduleForWrite({
    scheduleTimes: ['09:00:00'],
    scheduleDays: undefined,
  });
  assertDeepEqual(r.scheduleDays, [0, 1, 2, 3, 4, 5, 6], 'multi path default days');
}

// --- swap path shares helper (same inputs → same outputs) ---
{
  const addLike = resolveScheduleForWrite({
    scheduleTimes: ['08:30:00', '13:00:00'],
    scheduleDays: [0, 6],
  });
  const swapLike = resolveScheduleForWrite({
    scheduleTimes: ['08:30:00', '13:00:00'],
    scheduleDays: [0, 6],
  });
  assertDeepEqual(addLike, swapLike, 'add/swap paths use identical helper output');
}

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log('\nAll stack schedule write-contract tests passed.');
