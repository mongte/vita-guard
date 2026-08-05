import type { ProductMatch } from './schemas';

/**
 * Offline catalog pack shipped with the app (build-time full export).
 * Policy: full_catalog — no size budget (claims + ingredients included).
 * @see docs/design-catalog-resolve-cascade.md
 */

export type OfflineClaim = {
  claim_text: string;
  claim_code: string | null;
  source_system: string | null;
};

export type OfflineIngredient = {
  name: string;
  amount_text: string | null;
  amount_value: number | null;
  amount_unit: string | null;
  is_primary: boolean | null;
};

export type OfflineProductCard = {
  product_id: string;
  name: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  barcode: string | null;
  report_no: string | null;
  daily_dose_text?: string | null;
  how_to_take_text?: string | null;
  timing_text?: string | null;
  min_interval_hours?: number | null;
  form?: string | null;
  image_url?: string | null;
  data_completeness?: number | null;
  claims?: OfflineClaim[];
  ingredients?: OfflineIngredient[];
  /** Pre-localization English (or other) name when display name is KO. */
  name_original?: string | null;
  translation_status?: 'native' | 'ok' | 'pending' | 'partial' | 'failed' | null;
};

export type OfflineCatalogBundle = {
  version: number;
  generatedAt: string;
  source: string;
  /** Present on v2+ bundles. */
  policy?: 'full_catalog' | string;
  count: number;
  byBarcode: Record<string, string>;
  byReportNo?: Record<string, string[]>;
  products: Record<string, OfflineProductCard>;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const rawBundle = require('../../../assets/catalog/products.bundle.json') as OfflineCatalogBundle;

let cached: OfflineCatalogBundle | null = null;

export function getOfflineCatalogBundle(): OfflineCatalogBundle {
  if (!cached) {
    cached = rawBundle;
  }
  return cached;
}

/** Digits-only barcode → ProductMatch[] (0 or 1). Exact only. */
export function offlineMatchByBarcode(digits: string): ProductMatch[] {
  if (!digits) return [];
  const bundle = getOfflineCatalogBundle();
  const productId = bundle.byBarcode[digits];
  if (!productId) return [];
  const card = bundle.products[productId];
  if (!card) return [];
  return [
    {
      product_id: card.product_id,
      name: card.name,
      brand_name: card.brand_name,
      manufacturer_name: card.manufacturer_name,
      barcode: card.barcode,
      report_no: card.report_no,
      match_method: 'barcode',
      score: 1,
    },
  ];
}

export function offlineProductCard(productId: string): OfflineProductCard | null {
  return getOfflineCatalogBundle().products[productId] ?? null;
}

export function offlineCatalogMeta(): {
  version: number;
  generatedAt: string;
  source: string;
  policy: string;
  count: number;
  barcodeIndexSize: number;
} {
  const b = getOfflineCatalogBundle();
  return {
    version: b.version,
    generatedAt: b.generatedAt,
    source: b.source,
    policy: b.policy ?? 'legacy',
    count: b.count,
    barcodeIndexSize: Object.keys(b.byBarcode).length,
  };
}
