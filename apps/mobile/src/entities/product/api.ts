import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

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
  if (msg.includes('not authenticated') || msg.includes('JWT')) {
    return new ProductApiError(msg, 'not_authenticated');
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
 * Authenticated product card (claims, ingredients, Trust tiers).
 * Calls SECURITY DEFINER `get_product_detail` — no raw_payload.
 */
export async function getProductDetail(productId: string): Promise<ProductDetail | null> {
  if (!isSupabaseReady()) {
    throw new ProductApiError('Supabase is not configured', 'not_configured');
  }

  const { data, error } = await getSupabase().rpc('get_product_detail', {
    p_id: productId,
  });

  if (error) {
    throw mapRpcError(error);
  }

  // RPC returns null when product missing / inactive
  if (data == null) {
    return null;
  }

  const parsed = productDetailSchema.safeParse(data);
  if (!parsed.success) {
    throw new ProductApiError('Invalid get_product_detail response', 'parse_error');
  }
  return parsed.data;
}
