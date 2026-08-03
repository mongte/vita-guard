import { z } from 'zod';

/**
 * Zod boundaries for pending_products REST (KD17).
 * Client may only insert status=open and update open→cancelled (RLS + guard).
 */

export const pendingStatusSchema = z.enum([
  'open',
  'cancelled',
  'enriching',
  'needs_review',
  'promoted',
  'rejected',
  'duplicate',
]);

export const pendingProductSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  query_text: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  ocr_text: z.string().nullable().optional(),
  photo_path: z.string().nullable().optional(),
  status: pendingStatusSchema,
  /** Always null for client-visible inserts; service may set later. */
  matched_product_id: z.string().uuid().nullable().optional(),
  enrichment: z.unknown().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const pendingProductListSchema = z.array(pendingProductSchema);

export type PendingStatus = z.infer<typeof pendingStatusSchema>;
export type PendingProduct = z.infer<typeof pendingProductSchema>;

export type CreatePendingInput = {
  /** Optional client-generated UUID so photo can be uploaded before insert. */
  id?: string;
  queryText?: string | null;
  barcode?: string | null;
  ocrText?: string | null;
  /** Storage path `{user_id}/{pending_id}.jpg` — set only on insert (immutable). */
  photoPath?: string | null;
};
