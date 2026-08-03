import { useMutation } from '@tanstack/react-query';

import { matchProducts, type ProductMatch } from '@/entities/product';
import { normalizeBarcode } from '@/shared/lib/barcodes';

/** Aligns with productSearchKeys root so caches share invalidation. */
export const barcodeSearchKeys = {
  all: ['product-search'] as const,
  barcode: (b: string) => ['product-search', 'barcode', b] as const,
};

/**
 * One-shot barcode match via match_products(query_barcode).
 * Server exclusive branch: hit or empty — never fuzzy fall-through.
 */
export function useMatchBarcode() {
  return useMutation({
    mutationFn: async (raw: string): Promise<{ barcode: string; matches: ProductMatch[] }> => {
      const barcode = normalizeBarcode(raw);
      if (!barcode) {
        return { barcode: '', matches: [] };
      }
      const matches = await matchProducts({ queryBarcode: barcode });
      return { barcode, matches };
    },
  });
}
