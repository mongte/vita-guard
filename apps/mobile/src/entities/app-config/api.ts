import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

import { appConfigSchema, type AppConfig } from './schemas';

/** Safe defaults when RPC fails / offline — all stretch flags OFF. */
export const DEFAULT_APP_CONFIG: AppConfig = {
  ff_ocr_enabled: false,
  ff_llm_match_assist: false,
  ff_llm_issue_link: false,
  ff_push_trust: false,
  /** Catalog match/detail allowed without login (remote + local default for phone E2E). */
  ff_anon_search: true,
  match_rerank_epsilon: 0.08,
};

/**
 * Authenticated client-safe flags (KD28).
 * RPC only — never SELECT public.app_config.
 */
export async function getAppConfig(): Promise<AppConfig> {
  if (!isSupabaseReady()) {
    return DEFAULT_APP_CONFIG;
  }

  const { data, error } = await getSupabase().rpc('get_app_config');
  if (error || data == null) {
    return DEFAULT_APP_CONFIG;
  }

  const parsed = appConfigSchema.safeParse(data);
  if (!parsed.success) {
    return DEFAULT_APP_CONFIG;
  }
  return parsed.data;
}
