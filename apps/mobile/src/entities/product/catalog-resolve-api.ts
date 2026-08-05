import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';
import { env } from '@/shared/config/env';

import { ProductApiError } from './api';
import { productMatchSchema, type ProductMatch } from './schemas';

/**
 * Edge Function catalog-resolve: miss on local+DB → live API → DB upsert.
 * Works from Expo Go with anon/publishable key (function verify_jwt=false).
 * @see docs/design-catalog-resolve-cascade.md
 */

export type CatalogResolveLiveResult =
  | { found: true; match: ProductMatch; source: 'api_live' | 'db_race' }
  | { found: false; reason: string };

type EdgeOk = {
  found: true;
  source?: string;
  match: unknown;
};

type EdgeMiss = {
  found: false;
  reason?: string;
  error?: string;
};

export async function catalogResolveLive(
  barcodeDigits: string,
): Promise<CatalogResolveLiveResult> {
  if (!isSupabaseReady()) {
    throw new ProductApiError('Supabase is not configured', 'not_configured');
  }
  if (!barcodeDigits) {
    return { found: false, reason: 'empty_barcode' };
  }

  // Prefer raw fetch: more reliable with sb_publishable keys than functions.invoke JWT assumptions
  const url = `${env.supabaseUrl.replace(/\/$/, '')}/functions/v1/catalog-resolve`;
  try {
    const session = await getSupabase().auth.getSession();
    const userJwt = session.data.session?.access_token;
    const bearer = userJwt && !userJwt.startsWith('dev-') ? userJwt : env.supabaseAnonKey;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ barcode: barcodeDigits }),
    });

    const text = await res.text();
    let data: EdgeOk | EdgeMiss | null = null;
    try {
      data = text ? (JSON.parse(text) as EdgeOk | EdgeMiss) : null;
    } catch {
      return {
        found: false,
        reason: `invalid_json_status_${res.status}`,
      };
    }

    if (!res.ok) {
      // 404 function not deployed, 401 auth, etc.
      const reason =
        (data && 'reason' in data && data.reason) ||
        (data && 'error' in data && data.error) ||
        `http_${res.status}`;
      if (res.status === 404) {
        return { found: false, reason: 'function_not_deployed' };
      }
      return { found: false, reason: String(reason) };
    }

    if (!data || typeof data !== 'object') {
      return { found: false, reason: 'empty_response' };
    }

    if ('found' in data && data.found === false) {
      return {
        found: false,
        reason: data.reason || data.error || 'not_found',
      };
    }

    if ('found' in data && data.found === true) {
      const parsed = productMatchSchema.safeParse(data.match);
      if (!parsed.success) {
        throw new ProductApiError('Invalid catalog-resolve match', 'parse_error');
      }
      const src = data.source === 'db_race' ? 'db_race' : 'api_live';
      return { found: true, match: parsed.data, source: src };
    }

    return { found: false, reason: 'unknown_shape' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'network_error';
    return { found: false, reason: msg };
  }
}

/** Client flag: skip Edge step when false. Default ON when Supabase is configured. */
export function isLiveCatalogResolveEnabled(): boolean {
  const raw = process.env.EXPO_PUBLIC_FF_CATALOG_LIVE_RESOLVE;
  if (raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  return Boolean(env.supabaseAnonKey);
}
