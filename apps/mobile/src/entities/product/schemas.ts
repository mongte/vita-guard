import { z } from 'zod';

/**
 * Zod boundaries for catalog RPCs (KD17).
 * Mirrors match_products row shape + get_product_detail jsonb (PR2c).
 * No raw_payload. No medical interpretation fields.
 */

export const matchMethodSchema = z.enum([
  'barcode',
  'exact_name',
  'fuzzy',
  'ocr_fuzzy',
]);

export const productMatchSchema = z.object({
  product_id: z.string().uuid(),
  name: z.string(),
  brand_name: z.string().nullable(),
  manufacturer_name: z.string().nullable(),
  barcode: z.string().nullable(),
  report_no: z.string().nullable(),
  match_method: z.string(),
  score: z.number(),
});

export const productMatchListSchema = z.array(productMatchSchema);

export const productCoreSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  brand_name: z.string().nullable(),
  manufacturer_name: z.string().nullable(),
  barcode: z.string().nullable(),
  report_no: z.string().nullable(),
  daily_dose_text: z.string().nullable(),
  how_to_take_text: z.string().nullable(),
  timing_text: z.string().nullable(),
  min_interval_hours: z.number().nullable(),
  form: z.string().nullable(),
  image_url: z.string().nullable(),
  data_completeness: z.number().nullable().optional(),
  /** Original name before KO localization (overseas). */
  name_original: z.string().nullable().optional(),
  translation_status: z
    .enum(['native', 'ok', 'pending', 'partial', 'failed'])
    .nullable()
    .optional(),
  translation_method: z.string().nullable().optional(),
  display_locale: z.string().nullable().optional(),
});

export const productClaimSchema = z.object({
  claim_text: z.string(),
  claim_code: z.string().nullable().optional(),
  source_system: z.string().nullable().optional(),
});

export const productIngredientSchema = z.object({
  name: z.string(),
  amount_text: z.string().nullable().optional(),
  amount_value: z.number().nullable().optional(),
  amount_unit: z.string().nullable().optional(),
  is_primary: z.boolean().nullable().optional(),
});

export const trustIssueSchema = z.object({
  id: z.string().uuid(),
  issue_type: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  source_url: z.string().nullable().optional(),
  published_at: z.string().nullable().optional(),
  link_method: z.string().nullable().optional(),
  confidence: z.number().nullable().optional(),
  manufacturer_matched: z.boolean().nullable().optional(),
  trust_tier: z.enum(['confirmed', 'possible']).optional(),
});

export const dataSourceSchema = z.object({
  source_system: z.string(),
  external_key: z.string().nullable().optional(),
});

export const productDetailSchema = z.object({
  product: productCoreSchema,
  claims: z.array(productClaimSchema).default([]),
  ingredients: z.array(productIngredientSchema).default([]),
  /** Catalog provenance for attribution (e.g. open_food_facts ODbL). */
  data_sources: z.array(dataSourceSchema).default([]),
  active_issues_confirmed: z.array(trustIssueSchema).default([]),
  active_issues_possible: z.array(trustIssueSchema).default([]),
});

export type ProductMatch = z.infer<typeof productMatchSchema>;
export type ProductCore = z.infer<typeof productCoreSchema>;
export type ProductClaim = z.infer<typeof productClaimSchema>;
export type ProductIngredient = z.infer<typeof productIngredientSchema>;
export type TrustIssue = z.infer<typeof trustIssueSchema>;
export type DataSource = z.infer<typeof dataSourceSchema>;
export type ProductDetail = z.infer<typeof productDetailSchema>;
