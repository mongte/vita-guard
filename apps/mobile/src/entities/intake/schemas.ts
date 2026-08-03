import { z } from 'zod';

/** Model A intake row — one per stack item per local calendar day. */
export const intakeStatusSchema = z.enum(['taken', 'skipped']);
export const intakeSourceSchema = z.enum(['manual', 'alarm', 'widget']);

export const intakeLogSchema = z.object({
  id: z.string().uuid().optional(),
  stack_item_id: z.string().uuid(),
  taken_on: z.string(),
  taken_at: z.string(),
  status: intakeStatusSchema,
  source: intakeSourceSchema.optional().default('manual'),
  client_id: z.string().uuid().nullable().optional(),
});

export type IntakeStatus = z.infer<typeof intakeStatusSchema>;
export type IntakeSource = z.infer<typeof intakeSourceSchema>;
export type IntakeLog = z.infer<typeof intakeLogSchema>;

export type UpsertIntakeInput = {
  stackItemId: string;
  /** YYYY-MM-DD in profiles.timezone (client uses local wall date as proxy; KD26). */
  takenOn: string;
  status: IntakeStatus;
  source?: IntakeSource;
  /** Offline queue idempotency key */
  clientId?: string;
  /** ISO timestamp; defaults to now */
  takenAt?: string;
};

export type DeleteIntakeInput = {
  stackItemId: string;
  takenOn: string;
  /** Offline queue idempotency key (optional for undo) */
  clientId?: string;
};
