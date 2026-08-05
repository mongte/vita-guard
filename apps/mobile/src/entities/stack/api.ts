import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

import {
  DEFAULT_SCHEDULE_DAYS,
  DEFAULT_SCHEDULE_TIMES,
  stackTodayListSchema,
  type AddToStackInput,
  type StackTodayItem,
  type SwapStackProductInput,
  type UpdateStackItemInput,
} from './schemas';

export class StackApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'StackApiError';
    this.code = code;
  }
}

function mapError(error: { message?: string; code?: string } | null): StackApiError {
  const msg = error?.message ?? 'Stack request failed';
  if (msg.includes('not authenticated') || msg.includes('JWT')) {
    return new StackApiError(msg, 'not_authenticated');
  }
  // unique active (user_id, product_id)
  if (
    error?.code === '23505' ||
    msg.includes('user_stack_active_product') ||
    msg.includes('duplicate key')
  ) {
    return new StackApiError(msg, 'already_in_stack');
  }
  if (msg.includes('violates foreign key') || error?.code === '23503') {
    return new StackApiError(msg, 'invalid_product');
  }
  return new StackApiError(msg, error?.code ?? 'api_error');
}

/** Local calendar YYYY-MM-DD (device wall clock; RPC may still use profile TZ for intake day). */
export function localDateIso(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Days since started_at (inclusive of start day as day 0).
 * Client-side 복용 기간 display.
 */
export function daysOnStack(startedAt: string | null | undefined, today = new Date()): number | null {
  if (!startedAt?.trim()) return null;
  const parts = startedAt.trim().slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, day] = parts as [number, number, number];
  const start = new Date(y, m - 1, day);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.floor((end.getTime() - start.getTime()) / 86_400_000);
  return diff >= 0 ? diff : 0;
}

async function requireUserId(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) {
    throw new StackApiError(error?.message ?? 'not authenticated', 'not_authenticated');
  }
  return data.user.id;
}

/**
 * Home / Stack hydrate — SECURITY DEFINER RPC only.
 * Never `user_stack_items.select('*, products(*)')`.
 */
export async function getMyStackToday(takenOn?: string | null): Promise<StackTodayItem[]> {
  if (!isSupabaseReady()) {
    throw new StackApiError('Supabase is not configured', 'not_configured');
  }

  const params: { p_taken_on?: string } = {};
  if (takenOn?.trim()) {
    params.p_taken_on = takenOn.trim();
  }

  const { data, error } = await getSupabase().rpc('get_my_stack_today', params);

  if (error) {
    throw mapError(error);
  }

  const parsed = stackTodayListSchema.safeParse(data ?? []);
  if (!parsed.success) {
    throw new StackApiError('Invalid get_my_stack_today response', 'parse_error');
  }
  return parsed.data;
}

/**
 * Resolve schedule_times / schedule_days for stack insert (KD-S13 / KD-S14).
 * - alarmsDisabled → [] / []
 * - explicit non-empty times → as provided
 * - omit / empty without flag → defaults (never silent empty for opt-out)
 */
function resolveScheduleForWrite(input: {
  scheduleTimes?: string[];
  scheduleDays?: number[];
  alarmsDisabled?: boolean;
}): { scheduleTimes: string[]; scheduleDays: number[] } {
  if (input.alarmsDisabled) {
    return {
      scheduleTimes: [],
      scheduleDays: input.scheduleDays?.length ? input.scheduleDays : [],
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

/**
 * Insert stack row after confirm sheet (KD7).
 * Copies catalog min_interval_hours / timing_text defaults (KD30).
 * Schedule write contract: KD-S13.
 */
export async function addToStack(input: AddToStackInput): Promise<{ id: string }> {
  if (!isSupabaseReady()) {
    throw new StackApiError('Supabase is not configured', 'not_configured');
  }

  const userId = await requireUserId();
  const startedAt = input.startedAt?.trim() || localDateIso();
  const { scheduleTimes, scheduleDays } = resolveScheduleForWrite(input);

  const row = {
    user_id: userId,
    product_id: input.productId,
    started_at: startedAt,
    min_interval_hours: input.minIntervalHours ?? null,
    interval_guidance_text: input.intervalGuidanceText?.trim() || null,
    dose_label: input.doseLabel?.trim() || null,
    notes: input.notes?.trim() || null,
    watch_enabled: input.watchEnabled ?? true,
    suppress_alarms_within_interval: input.suppressAlarmsWithinInterval ?? false,
    schedule_times: scheduleTimes,
    schedule_days: scheduleDays,
    is_active: true,
  };

  const { data, error } = await getSupabase()
    .from('user_stack_items')
    .insert(row)
    .select('id')
    .single();

  if (error) {
    throw mapError(error);
  }
  if (!data?.id) {
    throw new StackApiError('Insert returned no id', 'api_error');
  }
  return { id: data.id as string };
}

/** Owner REST update (RLS). Invalidate stack-today after. */
export async function updateStackItem(
  stackItemId: string,
  patch: UpdateStackItemInput,
): Promise<void> {
  if (!isSupabaseReady()) {
    throw new StackApiError('Supabase is not configured', 'not_configured');
  }

  const body: Record<string, unknown> = {};
  if (patch.startedAt !== undefined) body.started_at = patch.startedAt;
  if (patch.minIntervalHours !== undefined) {
    body.min_interval_hours = patch.minIntervalHours;
  }
  if (patch.intervalGuidanceText !== undefined) {
    body.interval_guidance_text = patch.intervalGuidanceText;
  }
  if (patch.doseLabel !== undefined) body.dose_label = patch.doseLabel;
  if (patch.notes !== undefined) body.notes = patch.notes;
  if (patch.watchEnabled !== undefined) body.watch_enabled = patch.watchEnabled;
  if (patch.suppressAlarmsWithinInterval !== undefined) {
    body.suppress_alarms_within_interval = patch.suppressAlarmsWithinInterval;
  }
  if (patch.isActive !== undefined) body.is_active = patch.isActive;
  if (patch.scheduleTimes !== undefined) body.schedule_times = patch.scheduleTimes;
  if (patch.scheduleDays !== undefined) body.schedule_days = patch.scheduleDays;

  if (Object.keys(body).length === 0) return;

  const { error } = await getSupabase()
    .from('user_stack_items')
    .update(body)
    .eq('id', stackItemId);

  if (error) {
    throw mapError(error);
  }
}

export async function deactivateStackItem(stackItemId: string): Promise<void> {
  return updateStackItem(stackItemId, { isActive: false });
}

/**
 * Product swap: soft-deactivate old row + insert new active row (design Feature 1 step 6).
 * Preserves started_at when provided so 복용 기간 continuity is optional.
 * Schedule fields use the same write contract as add (KD-S14).
 */
export async function swapStackProduct(input: SwapStackProductInput): Promise<{ id: string }> {
  if (!isSupabaseReady()) {
    throw new StackApiError('Supabase is not configured', 'not_configured');
  }

  const userId = await requireUserId();

  // Deactivate first so unique (user_id, product_id) active index is free if same product edge case
  const { error: deactError } = await getSupabase()
    .from('user_stack_items')
    .update({ is_active: false })
    .eq('id', input.stackItemId)
    .eq('user_id', userId);

  if (deactError) {
    throw mapError(deactError);
  }

  const startedAt = input.startedAt?.trim() || localDateIso();
  const { scheduleTimes, scheduleDays } = resolveScheduleForWrite(input);

  const { data, error } = await getSupabase()
    .from('user_stack_items')
    .insert({
      user_id: userId,
      product_id: input.newProductId,
      started_at: startedAt,
      min_interval_hours: input.minIntervalHours ?? null,
      interval_guidance_text: input.intervalGuidanceText?.trim() || null,
      dose_label: input.doseLabel?.trim() || null,
      notes: input.notes?.trim() || null,
      watch_enabled: input.watchEnabled ?? true,
      suppress_alarms_within_interval: input.suppressAlarmsWithinInterval ?? false,
      schedule_times: scheduleTimes,
      schedule_days: scheduleDays,
      is_active: true,
    })
    .select('id')
    .single();

  if (error) {
    // Best-effort re-activate old if insert failed (unique / FK)
    await getSupabase()
      .from('user_stack_items')
      .update({ is_active: true })
      .eq('id', input.stackItemId)
      .eq('user_id', userId);
    throw mapError(error);
  }

  if (!data?.id) {
    throw new StackApiError('Swap insert returned no id', 'api_error');
  }
  return { id: data.id as string };
}
