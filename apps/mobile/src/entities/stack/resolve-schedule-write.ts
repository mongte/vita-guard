/**
 * KD-S13 / KD-S14 schedule write contract (pure — scripts may import via relative path).
 * No React, Expo, @/ aliases, or network.
 */

/** Default morning dose so local alarms work without extra edit (PR7). */
export const DEFAULT_SCHEDULE_TIMES = ['09:00:00'] as const;
export const DEFAULT_SCHEDULE_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export type ResolveScheduleWriteInput = {
  scheduleTimes?: string[];
  scheduleDays?: number[];
  alarmsDisabled?: boolean;
};

/**
 * Resolve schedule_times / schedule_days for stack insert (KD-S13 / KD-S14).
 * - alarmsDisabled → [] / [] (days always empty when disabled)
 * - explicit non-empty times → as provided
 * - omit / empty without flag → defaults (never silent empty for opt-out)
 */
export function resolveScheduleForWrite(input: ResolveScheduleWriteInput): {
  scheduleTimes: string[];
  scheduleDays: number[];
} {
  if (input.alarmsDisabled) {
    return {
      scheduleTimes: [],
      scheduleDays: [],
    };
  }
  if (input.scheduleTimes && input.scheduleTimes.length > 0) {
    return {
      scheduleTimes: input.scheduleTimes,
      scheduleDays:
        input.scheduleDays && input.scheduleDays.length > 0
          ? input.scheduleDays
          : [...DEFAULT_SCHEDULE_DAYS],
    };
  }
  return {
    scheduleTimes: [...DEFAULT_SCHEDULE_TIMES],
    scheduleDays:
      input.scheduleDays && input.scheduleDays.length > 0
        ? input.scheduleDays
        : [...DEFAULT_SCHEDULE_DAYS],
  };
}
