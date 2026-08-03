import { parseTimeParts } from './notification-ids';

export type IntervalClash = {
  earlierTime: string;
  laterTime: string;
  gapHours: number;
  minIntervalHours: number;
};

/**
 * KD30 — detect adjacent schedule_times closer than min_interval_hours.
 * Compares consecutive times on the same calendar day (sorted).
 * Overnight wrap is not treated as a same-day clash.
 */
export function findIntervalClashes(
  scheduleTimes: string[],
  minIntervalHours: number | null | undefined,
): IntervalClash[] {
  if (minIntervalHours == null || !(minIntervalHours > 0)) return [];

  const parsed = scheduleTimes
    .map((t) => {
      const p = parseTimeParts(t);
      if (!p) return null;
      return { raw: t, minutes: p.hour * 60 + p.minute, hhmm: p.hhmm };
    })
    .filter((x): x is NonNullable<typeof x> => x != null)
    .sort((a, b) => a.minutes - b.minutes);

  // Dedupe identical times
  const unique: typeof parsed = [];
  for (const p of parsed) {
    if (unique.length === 0 || unique[unique.length - 1]!.minutes !== p.minutes) {
      unique.push(p);
    }
  }

  const clashes: IntervalClash[] = [];
  for (let i = 1; i < unique.length; i++) {
    const prev = unique[i - 1]!;
    const curr = unique[i]!;
    const gapHours = (curr.minutes - prev.minutes) / 60;
    if (gapHours < minIntervalHours) {
      clashes.push({
        earlierTime: formatHhmmDisplay(prev.hhmm),
        laterTime: formatHhmmDisplay(curr.hhmm),
        gapHours,
        minIntervalHours,
      });
    }
  }
  return clashes;
}

function formatHhmmDisplay(hhmm: string): string {
  return `${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}`;
}

/**
 * After taken check-in with suppress flag: suppress fires until takenAt + minInterval.
 * Returns Date or null when no suppress window applies.
 */
export function suppressUntil(
  opts: {
    suppressAlarmsWithinInterval: boolean;
    minIntervalHours: number | null | undefined;
    intakeStatus: 'taken' | 'skipped' | null | undefined;
    takenAt: string | null | undefined;
  },
  now = new Date(),
): Date | null {
  if (!opts.suppressAlarmsWithinInterval) return null;
  if (opts.intakeStatus !== 'taken') return null;
  if (opts.minIntervalHours == null || !(opts.minIntervalHours > 0)) return null;
  if (!opts.takenAt) return null;

  const taken = new Date(opts.takenAt);
  if (Number.isNaN(taken.getTime())) return null;

  const until = new Date(taken.getTime() + opts.minIntervalHours * 3_600_000);
  if (until.getTime() <= now.getTime()) return null;
  return until;
}
