import { z } from 'zod';

/**
 * Client-safe app_config keys from get_app_config (KD28).
 * Jsonb values may be boolean | number | string; coerce flags carefully.
 */

const jsonBool = z.preprocess((v) => {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1) return true;
  if (v === 'false' || v === 0) return false;
  return v;
}, z.boolean());

export const appConfigSchema = z
  .object({
    ff_ocr_enabled: jsonBool.optional().default(false),
    ff_llm_match_assist: jsonBool.optional().default(false),
    ff_llm_issue_link: jsonBool.optional().default(false),
    ff_push_trust: jsonBool.optional().default(false),
    ff_anon_search: jsonBool.optional().default(false),
    match_rerank_epsilon: z.coerce.number().optional().default(0.08),
  })
  .passthrough();

export type AppConfig = z.infer<typeof appConfigSchema>;
