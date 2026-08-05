import * as Notifications from 'expo-notifications';

import type { StackTodayItem } from '@/entities/stack';
import { ko } from '@/shared/i18n/ko';

import { suppressUntil } from './interval-guard';
import {
  DOSE_CHANNEL_ID,
  IOS_PENDING_SOFT_CAP,
  doseIdPrefixForItem,
  doseNotificationId,
  isDoseNotificationId,
  jsDayToExpoWeekday,
  parseTimeParts,
} from './notification-ids';
import {
  ensureNotificationChannels,
  getDosePermissionStatus,
  notificationsSupported,
} from './permissions';

export type DesiredDoseAlarm = {
  identifier: string;
  stackItemId: string;
  productName: string;
  weekday0to6: number;
  hour: number;
  minute: number;
  hhmm: string;
  /** When set, use DATE trigger at this wall-clock instant (device local). */
  fireAt?: Date;
};

export type ReconcileResult = {
  scheduled: number;
  cancelled: number;
  permission: 'granted' | 'denied' | 'undetermined' | 'unsupported';
  mode: 'weekly' | 'rolling7' | 'none';
  clashes: number;
};

type ScheduleSlot = {
  hour: number;
  minute: number;
  hhmm: string;
};

function parseSlots(times: string[]): ScheduleSlot[] {
  const slots: ScheduleSlot[] = [];
  const seen = new Set<string>();
  for (const t of times) {
    const p = parseTimeParts(t);
    if (!p || seen.has(p.hhmm)) continue;
    seen.add(p.hhmm);
    slots.push({ hour: p.hour, minute: p.minute, hhmm: p.hhmm });
  }
  return slots;
}

function buildWeeklyDesired(items: StackTodayItem[]): DesiredDoseAlarm[] {
  const out: DesiredDoseAlarm[] = [];
  for (const item of items) {
    const slots = parseSlots(item.schedule_times ?? []);
    const days = (item.schedule_days?.length ? item.schedule_days : [0, 1, 2, 3, 4, 5, 6]).filter(
      (d) => d >= 0 && d <= 6,
    );
    if (slots.length === 0 || days.length === 0) continue;

    // Skip weekly for items with active post-taken suppress — handled via rolling window.
    const until = suppressUntil({
      suppressAlarmsWithinInterval: item.suppress_alarms_within_interval ?? false,
      minIntervalHours: item.min_interval_hours,
      intakeStatus: item.intake_today?.status,
      takenAt: item.intake_today?.taken_at,
    });
    if (until) continue;

    for (const day of days) {
      for (const slot of slots) {
        out.push({
          identifier: doseNotificationId(item.stack_item_id, day, slot.hhmm),
          stackItemId: item.stack_item_id,
          productName: item.product.name,
          weekday0to6: day,
          hour: slot.hour,
          minute: slot.minute,
          hhmm: slot.hhmm,
        });
      }
    }
  }
  return out;
}

/**
 * Next 7 local calendar days × schedule_times × schedule_days (KD26 device wall clock).
 * Applies post-taken interval suppress when enabled.
 */
function buildRolling7Desired(items: StackTodayItem[], now = new Date()): DesiredDoseAlarm[] {
  const out: DesiredDoseAlarm[] = [];
  const seenIds = new Set<string>();

  for (const item of items) {
    const slots = parseSlots(item.schedule_times ?? []);
    const days = new Set(
      (item.schedule_days?.length ? item.schedule_days : [0, 1, 2, 3, 4, 5, 6]).filter(
        (d) => d >= 0 && d <= 6,
      ),
    );
    if (slots.length === 0 || days.size === 0) continue;

    const until = suppressUntil(
      {
        suppressAlarmsWithinInterval: item.suppress_alarms_within_interval ?? false,
        minIntervalHours: item.min_interval_hours,
        intakeStatus: item.intake_today?.status,
        takenAt: item.intake_today?.taken_at,
      },
      now,
    );

    for (let offset = 0; offset < 7; offset++) {
      const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const jsDay = dayDate.getDay();
      if (!days.has(jsDay)) continue;

      for (const slot of slots) {
        const fireAt = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          slot.hour,
          slot.minute,
          0,
          0,
        );
        if (fireAt.getTime() <= now.getTime()) continue;
        if (until && fireAt.getTime() < until.getTime()) continue;

        const id = doseNotificationId(item.stack_item_id, jsDay, slot.hhmm);
        // Rolling window may map same weekday twice across 7 days — use date-suffixed id
        // for uniqueness while keeping cancel-by-prefix `dose:${stack_item_id}:`.
        const rollingId = `${id}:d${offset}`;
        if (seenIds.has(rollingId)) continue;
        seenIds.add(rollingId);

        out.push({
          identifier: rollingId,
          stackItemId: item.stack_item_id,
          productName: item.product.name,
          weekday0to6: jsDay,
          hour: slot.hour,
          minute: slot.minute,
          hhmm: slot.hhmm,
          fireAt,
        });
      }
    }
  }

  // Prefer sooner fires if we must cap under iOS limit
  out.sort((a, b) => (a.fireAt?.getTime() ?? 0) - (b.fireAt?.getTime() ?? 0));
  if (out.length > IOS_PENDING_SOFT_CAP) {
    return out.slice(0, IOS_PENDING_SOFT_CAP);
  }
  return out;
}

async function cancelAllDoseNotifications(): Promise<number> {
  if (!notificationsSupported()) return 0;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const dose = pending.filter((n) => isDoseNotificationId(n.identifier));
  await Promise.all(
    dose.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  return dose.length;
}

export async function cancelDoseAlarmsForItem(stackItemId: string): Promise<number> {
  if (!notificationsSupported()) return 0;
  const prefix = doseIdPrefixForItem(stackItemId);
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const match = pending.filter((n) => n.identifier.startsWith(prefix));
  await Promise.all(
    match.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  return match.length;
}

function contentFor(alarm: DesiredDoseAlarm): Notifications.NotificationContentInput {
  return {
    title: ko.alarms.notificationTitle,
    body: ko.alarms.notificationBody(alarm.productName),
    data: {
      type: 'dose',
      stackItemId: alarm.stackItemId,
      hhmm: alarm.hhmm,
      url: 'vitaguard://stack',
    },
    sound: true,
    ...(PlatformChannel()),
  };
}

function PlatformChannel(): { channelId?: string } {
  return { channelId: DOSE_CHANNEL_ID };
}

async function scheduleDesired(desired: DesiredDoseAlarm[]): Promise<number> {
  let count = 0;
  for (const alarm of desired) {
    const trigger: Notifications.NotificationTriggerInput = alarm.fireAt
      ? {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: alarm.fireAt,
          channelId: DOSE_CHANNEL_ID,
        }
      : {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: jsDayToExpoWeekday(alarm.weekday0to6),
          hour: alarm.hour,
          minute: alarm.minute,
          channelId: DOSE_CHANNEL_ID,
        };

    await Notifications.scheduleNotificationAsync({
      identifier: alarm.identifier,
      content: contentFor(alarm),
      trigger,
    });
    count += 1;
  }
  return count;
}

/**
 * Full reconcile of local dose alarms vs stack desired set.
 * Reschedule triggers: cold start, foreground, stack edit, permission grant, check-in suppress.
 */
export async function reconcileDoseAlarms(
  items: StackTodayItem[],
): Promise<ReconcileResult> {
  if (!notificationsSupported()) {
    return {
      scheduled: 0,
      cancelled: 0,
      permission: 'unsupported',
      mode: 'none',
      clashes: 0,
    };
  }

  const permission = await getDosePermissionStatus();
  if (permission !== 'granted') {
    const cancelled = await cancelAllDoseNotifications();
    return { scheduled: 0, cancelled, permission, mode: 'none', clashes: 0 };
  }

  await ensureNotificationChannels();

  const active = items; // RPC already returns active stack

  const anySuppress = active.some((item) =>
    Boolean(
      suppressUntil({
        suppressAlarmsWithinInterval: item.suppress_alarms_within_interval ?? false,
        minIntervalHours: item.min_interval_hours,
        intakeStatus: item.intake_today?.status,
        takenAt: item.intake_today?.taken_at,
      }),
    ),
  );

  let mode: ReconcileResult['mode'] = 'weekly';
  let desired = buildWeeklyDesired(active);

  // Rolling 7-day DATE triggers when suppress active or weekly set too large
  if (anySuppress || desired.length > IOS_PENDING_SOFT_CAP) {
    mode = 'rolling7';
    // For rolling mode, include all items (weekly builder skipped suppress items)
    desired = buildRolling7Desired(active);
  }

  // If weekly empty but items have times, still use rolling
  if (desired.length === 0) {
    const rolling = buildRolling7Desired(active);
    if (rolling.length > 0) {
      mode = 'rolling7';
      desired = rolling;
    }
  }

  const cancelled = await cancelAllDoseNotifications();
  const scheduled = desired.length > 0 ? await scheduleDesired(desired) : 0;

  return {
    scheduled,
    cancelled,
    permission,
    mode: scheduled === 0 ? 'none' : mode,
    clashes: 0,
  };
}

/** Configure foreground presentation once at app boot. */
export function configureNotificationHandler(): void {
  if (!notificationsSupported()) return;
  // Best-effort: disable Expo Go remote auto-reg before any token path runs
  void Notifications.setAutoServerRegistrationEnabledAsync?.(false).catch(() => undefined);
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}
