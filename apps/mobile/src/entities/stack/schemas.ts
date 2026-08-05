import { z } from 'zod';

import { trustIssueSchema } from '@/entities/product';

/**
 * Zod boundaries for get_my_stack_today + stack REST mutations (KD17).
 * Catalog product identity is nested in RPC payload — never join products from client.
 */

/** Postgres numeric often arrives as string via PostgREST. */
const numericNullable = z
  .union([z.number(), z.string(), z.null()])
  .nullable()
  .transform((v): number | null => {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  });

export const intakeTodaySchema = z
  .object({
    status: z.enum(['taken', 'skipped']),
    taken_at: z.string().nullable().optional(),
    source: z.string().nullable().optional(),
  })
  .nullable();

export const stackTodayProductSchema = z.object({
  name: z.string(),
  brand_name: z.string().nullable().optional(),
  manufacturer_name: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  report_no: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  daily_dose_text: z.string().nullable().optional(),
  how_to_take_text: z.string().nullable().optional(),
  timing_text: z.string().nullable().optional(),
  min_interval_hours: numericNullable.optional().default(null),
});

export const stackTodayItemSchema = z.object({
  stack_item_id: z.string().uuid(),
  product_id: z.string().uuid(),
  started_at: z.string().nullable(),
  schedule_times: z.array(z.string()).default([]),
  schedule_days: z.array(z.number()).default([0, 1, 2, 3, 4, 5, 6]),
  dose_label: z.string().nullable().optional(),
  min_interval_hours: numericNullable,
  interval_guidance_text: z.string().nullable().optional(),
  suppress_alarms_within_interval: z.boolean().optional().default(false),
  watch_enabled: z.boolean(),
  notes: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  product: stackTodayProductSchema,
  intake_today: intakeTodaySchema.optional().default(null),
  trust_issues_confirmed: z.array(trustIssueSchema).default([]),
  trust_issues_possible: z.array(trustIssueSchema).default([]),
});

export const stackTodayListSchema = z.array(stackTodayItemSchema);

export type IntakeToday = z.infer<typeof intakeTodaySchema>;
export type StackTodayProduct = z.infer<typeof stackTodayProductSchema>;
export type StackTodayItem = z.infer<typeof stackTodayItemSchema>;

/** Re-export pure write-contract defaults (KD-S13). */
export {
  DEFAULT_SCHEDULE_DAYS,
  DEFAULT_SCHEDULE_TIMES,
  resolveScheduleForWrite,
  type ResolveScheduleWriteInput,
} from './resolve-schedule-write';

export type AddToStackInput = {
  productId: string;
  /** ISO date YYYY-MM-DD; defaults to local calendar day */
  startedAt?: string | null;
  /** Catalog copy on add (KD30) */
  minIntervalHours?: number | null;
  /** From product.timing_text */
  intervalGuidanceText?: string | null;
  doseLabel?: string | null;
  notes?: string | null;
  watchEnabled?: boolean;
  /**
   * Explicit times (HH:MM or HH:MM:SS).
   * Omitted/empty without `alarmsDisabled` → DEFAULT_SCHEDULE_TIMES (KD-S13).
   * With `alarmsDisabled: true` → persisted as [].
   */
  scheduleTimes?: string[];
  /** 0=Sun … 6=Sat — defaults to all days (empty when alarmsDisabled) */
  scheduleDays?: number[];
  /**
   * When true, persist schedule_times=[] (and empty days).
   * Must not fall back to DEFAULT_SCHEDULE_TIMES (KD-S13).
   */
  alarmsDisabled?: boolean;
  suppressAlarmsWithinInterval?: boolean;
};

export type UpdateStackItemInput = {
  startedAt?: string | null;
  minIntervalHours?: number | null;
  intervalGuidanceText?: string | null;
  doseLabel?: string | null;
  notes?: string | null;
  watchEnabled?: boolean;
  suppressAlarmsWithinInterval?: boolean;
  isActive?: boolean;
  scheduleTimes?: string[];
  scheduleDays?: number[];
};

export type SwapStackProductInput = {
  stackItemId: string;
  newProductId: string;
  /** Preserve prior started_at when provided */
  startedAt?: string | null;
  minIntervalHours?: number | null;
  intervalGuidanceText?: string | null;
  /** Same write contract as AddToStackInput (KD-S14) */
  scheduleTimes?: string[];
  scheduleDays?: number[];
  alarmsDisabled?: boolean;
  suppressAlarmsWithinInterval?: boolean;
  doseLabel?: string | null;
  notes?: string | null;
  watchEnabled?: boolean;
};
