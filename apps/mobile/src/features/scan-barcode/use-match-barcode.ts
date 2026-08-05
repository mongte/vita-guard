import { useMutation } from '@tanstack/react-query';

import type { ProductMatch } from '@/entities/product';

import {
  resolveBarcode,
  type ResolveSource,
} from './resolve-product';

/** Aligns with productSearchKeys root so caches share invalidation. */
export const barcodeSearchKeys = {
  all: ['product-search'] as const,
  barcode: (b: string) => ['product-search', 'barcode', b] as const,
};

export type MatchBarcodeResult = {
  barcode: string;
  matches: ProductMatch[];
  source: ResolveSource;
  missReason?: string;
};

/**
 * Barcode resolve cascade (exclusive exact barcode, no fuzzy):
 * offline JSON → DB match_products → Edge catalog-resolve (API→DB) → miss.
 * @see docs/design-catalog-resolve-cascade.md
 */
export function useMatchBarcode() {
  return useMutation({
    mutationFn: async (raw: string): Promise<MatchBarcodeResult> => {
      return resolveBarcode(raw);
    },
  });
}
