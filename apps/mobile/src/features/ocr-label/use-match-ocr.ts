import { useMutation } from '@tanstack/react-query';

import { matchProducts, type ProductMatch } from '@/entities/product';

import {
  extractOcrTokens,
  type OcrExtractResult,
} from './extract-ocr-tokens';

export type MatchOcrResult = {
  matches: ProductMatch[];
  extracted: OcrExtractResult;
};

/**
 * Image URI → on-device tokens → match_products(ocr_tokens).
 * Only invoked when ff_ocr_enabled (caller gates UI).
 */
export function useMatchOcr() {
  return useMutation({
    mutationFn: async (imageUri: string): Promise<MatchOcrResult> => {
      const extracted = await extractOcrTokens(imageUri);
      if (extracted.tokens.length === 0) {
        return { matches: [], extracted };
      }
      const matches = await matchProducts({ ocrTokens: extracted.tokens });
      return { matches, extracted };
    },
  });
}
