/**
 * Stable local notification ID scheme (reliability contract):
 *   id = `dose:${stack_item_id}:${weekday0to6}:${HHMM}`
 * Cancel by prefix `dose:${stack_item_id}:` on edit/deactivate.
 */

export const DOSE_ID_PREFIX = 'dose:';
export const DOSE_CHANNEL_ID = 'dose-reminders';
export const TRUST_CHANNEL_ID = 'trust-alerts';

/** iOS pending notification soft cap — schedule rolling window under this. */
export const IOS_PENDING_SOFT_CAP = 56;

export function doseNotificationId(
  stackItemId: string,
  weekday0to6: number,
  hhmm: string,
): string {
  return `${DOSE_ID_PREFIX}${stackItemId}:${weekday0to6}:${hhmm}`;
}

export function doseIdPrefixForItem(stackItemId: string): string {
  return `${DOSE_ID_PREFIX}${stackItemId}:`;
}

export function isDoseNotificationId(id: string): boolean {
  return id.startsWith(DOSE_ID_PREFIX);
}

/** Normalize "9:00", "09:00:00", "09:00" → "0900" for IDs. */
export function toHhmm(time: string): string | null {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return `${String(h).padStart(2, '0')}${String(min).padStart(2, '0')}`;
}

export function parseTimeParts(
  time: string,
): { hour: number; minute: number; hhmm: string } | null {
  const hhmm = toHhmm(time);
  if (!hhmm) return null;
  return {
    hour: Number(hhmm.slice(0, 2)),
    minute: Number(hhmm.slice(2, 4)),
    hhmm,
  };
}

/** JS getDay() 0=Sun → Expo weekly weekday 1=Sun … 7=Sat */
export function jsDayToExpoWeekday(jsDay0to6: number): number {
  return jsDay0to6 + 1;
}
