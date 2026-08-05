import {
  matchProducts,
  ProductApiError,
  type ProductMatch,
} from '@/entities/product';
import {
  catalogResolveLive,
  isLiveCatalogResolveEnabled,
} from '@/entities/product/catalog-resolve-api';
import { offlineMatchByBarcode } from '@/entities/product/offline-catalog';
import { isSupabaseReady } from '@/shared/api/supabase';
import { normalizeBarcode } from '@/shared/lib/barcodes';

/**
 * Catalog resolve cascade (design-catalog-resolve-cascade):
 *   1. offline JSON bundle
 *   2. Supabase match_products (DB)
 *   3. Edge catalog-resolve (external API → DB upsert)
 *   4. miss
 */

export type ResolveSource = 'offline_json' | 'db_rpc' | 'api_live' | 'db_race' | 'miss';

export type ResolveBarcodeResult = {
  barcode: string;
  matches: ProductMatch[];
  source: ResolveSource;
  /** Optional machine reason when source=miss */
  missReason?: string;
};

export async function resolveBarcode(raw: string): Promise<ResolveBarcodeResult> {
  const barcode = normalizeBarcode(raw);
  if (!barcode) {
    return { barcode: '', matches: [], source: 'miss', missReason: 'invalid_barcode' };
  }

  // 1) Offline resource JSON — no network
  const offline = offlineMatchByBarcode(barcode);
  if (offline.length > 0) {
    return { barcode, matches: offline, source: 'offline_json' };
  }

  // 2) Remote DB via RPC
  if (isSupabaseReady()) {
    try {
      const dbMatches = await matchProducts({ queryBarcode: barcode });
      if (dbMatches.length > 0) {
        return { barcode, matches: dbMatches, source: 'db_rpc' };
      }
    } catch (e) {
      // Fall through to live resolve unless hard config error
      if (e instanceof ProductApiError && e.code === 'not_configured') {
        throw e;
      }
      // Network/RPC error: still try live if enabled, else rethrow
      if (!isLiveCatalogResolveEnabled()) {
        throw e;
      }
    }
  }

  // 3) Live API → DB (Edge)
  if (isSupabaseReady() && isLiveCatalogResolveEnabled()) {
    try {
      const live = await catalogResolveLive(barcode);
      if (live.found) {
        return {
          barcode,
          matches: [live.match],
          source: live.source === 'db_race' ? 'db_race' : 'api_live',
        };
      }
      return {
        barcode,
        matches: [],
        source: 'miss',
        missReason: live.reason,
      };
    } catch (e) {
      if (e instanceof ProductApiError) {
        // Soft-fail live resolve → treat as miss with reason (scan UI can show miss)
        if (e.code === 'rpc_error' || e.code === 'parse_error') {
          return {
            barcode,
            matches: [],
            source: 'miss',
            missReason: e.message,
          };
        }
        throw e;
      }
      return {
        barcode,
        matches: [],
        source: 'miss',
        missReason: e instanceof Error ? e.message : 'live_resolve_failed',
      };
    }
  }

  return {
    barcode,
    matches: [],
    source: 'miss',
    missReason: isSupabaseReady() ? 'not_in_catalog' : 'not_configured',
  };
}
