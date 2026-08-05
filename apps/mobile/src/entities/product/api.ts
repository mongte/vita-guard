import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

import { offlineProductCard } from './offline-catalog';
import {
  productDetailSchema,
  productMatchListSchema,
  type ProductDetail,
  type ProductMatch,
} from './schemas';

export class ProductApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'ProductApiError';
    this.code = code;
  }
}

function mapRpcError(error: { message?: string; code?: string } | null): ProductApiError {
  const msg = error?.message ?? 'RPC failed';
  const lower = msg.toLowerCase();
  // PostgREST returns 42501 "permission denied for function …" when called as anon
  // (no user JWT / fake __DEV__ session). Map to login prompt, not generic failure.
  if (
    lower.includes('not authenticated') ||
    lower.includes('permission denied') ||
    lower.includes('jwt') ||
    lower.includes('invalid claim') ||
    lower.includes('invalid token') ||
    error?.code === 'PGRST301' ||
    error?.code === '42501'
  ) {
    return new ProductApiError(msg, 'not_authenticated');
  }
  if (
    lower.includes('invalid api key') ||
    lower.includes('no api key') ||
    lower.includes('apikey') ||
    error?.code === '401' ||
    error?.code === '403'
  ) {
    return new ProductApiError(msg, 'not_configured');
  }
  if (msg.includes('rate_limit_exceeded') || error?.code === 'P0001') {
    return new ProductApiError(msg, 'rate_limit');
  }
  return new ProductApiError(msg, error?.code ?? 'rpc_error');
}

export type MatchProductsParams = {
  queryText?: string | null;
  queryBarcode?: string | null;
  ocrTokens?: string[] | null;
  matchLimit?: number;
  minScore?: number;
};

/**
 * Authenticated catalog search (KD20/29).
 * Calls SECURITY DEFINER `match_products` — never direct table SELECT.
 */
export async function matchProducts(
  params: MatchProductsParams,
): Promise<ProductMatch[]> {
  if (!isSupabaseReady()) {
    throw new ProductApiError('Supabase is not configured', 'not_configured');
  }

  const queryText = params.queryText?.trim() || null;
  const queryBarcode = params.queryBarcode?.trim() || null;
  const ocrTokens =
    params.ocrTokens && params.ocrTokens.length > 0 ? params.ocrTokens : null;

  if (!queryText && !queryBarcode && !ocrTokens) {
    return [];
  }

  const { data, error } = await getSupabase().rpc('match_products', {
    query_text: queryText,
    query_barcode: queryBarcode,
    ocr_tokens: ocrTokens,
    match_limit: params.matchLimit ?? 20,
    min_score: params.minScore ?? 0.15,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const parsed = productMatchListSchema.safeParse(data ?? []);
  if (!parsed.success) {
    throw new ProductApiError('Invalid match_products response', 'parse_error');
  }
  return parsed.data;
}

/**
 * Product card (claims, ingredients, Trust tiers).
 * Prefer RPC `get_product_detail`; fall back to offline bundle card when DB miss.
 */
export async function getProductDetail(productId: string): Promise<ProductDetail | null> {
  if (isSupabaseReady()) {
    const { data, error } = await getSupabase().rpc('get_product_detail', {
      p_id: productId,
    });

    if (!error && data != null) {
      const parsed = productDetailSchema.safeParse(data);
      if (!parsed.success) {
        throw new ProductApiError('Invalid get_product_detail response', 'parse_error');
      }
      return parsed.data;
    }

    // Network / not found → try offline pack before failing hard
    if (error && !String(error.message ?? '').toLowerCase().includes('not found')) {
      const offline = offlineDetailFromBundle(productId);
      if (offline) return offline;
      throw mapRpcError(error);
    }
  }

  return offlineDetailFromBundle(productId);
}

/** ProductDetail from full offline JSON bundle (claims + ingredients; trust issues empty offline). */
function offlineDetailFromBundle(productId: string): ProductDetail | null {
  const card = offlineProductCard(productId);
  if (!card) return null;
  return {
    product: {
      id: card.product_id,
      name: card.name,
      brand_name: card.brand_name,
      manufacturer_name: card.manufacturer_name,
      barcode: card.barcode,
      report_no: card.report_no,
      daily_dose_text: card.daily_dose_text ?? null,
      how_to_take_text: card.how_to_take_text ?? null,
      timing_text: card.timing_text ?? null,
      min_interval_hours: card.min_interval_hours ?? null,
      form: card.form ?? null,
      image_url: card.image_url ?? null,
      data_completeness: card.data_completeness ?? null,
    },
    claims: (card.claims ?? []).map((c) => ({
      claim_text: c.claim_text,
      claim_code: c.claim_code,
      source_system: c.source_system,
    })),
    ingredients: (card.ingredients ?? []).map((i) => ({
      name: i.name,
      amount_text: i.amount_text,
      amount_value: i.amount_value,
      amount_unit: i.amount_unit,
      is_primary: i.is_primary,
    })),
    data_sources: [],
    active_issues_confirmed: [],
    active_issues_possible: [],
  };
}
