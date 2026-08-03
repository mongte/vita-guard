import { Platform } from 'react-native';

import { tokenizeOcrLines } from './tokenize';

/**
 * OCR engine flag (cuttable stretch).
 * - `expo-text-extractor`: on-device ML Kit / Vision when supported
 * - `stub`: native module missing / web / unsupported — no cloud OCR
 */
export type OcrEngine = 'expo-text-extractor' | 'stub';

export type OcrExtractResult = {
  tokens: string[];
  engine: OcrEngine;
  /** Recognized lines (local only; not uploaded). Empty for stub. */
  rawLines: string[];
};

/**
 * Extract product-label tokens from a local image URI.
 * Prefer expo-text-extractor; fall back to documented stub (empty tokens).
 * Photo stays on-device — only tokens may leave the device via match_products.
 */
export async function extractOcrTokens(imageUri: string): Promise<OcrExtractResult> {
  if (!imageUri || Platform.OS === 'web') {
    return { tokens: [], engine: 'stub', rawLines: [] };
  }

  try {
    // Optional native path — module may be absent in Expo Go / web builds.
    const mod = await import('expo-text-extractor');
    if (mod.isSupported) {
      const lines = await mod.extractTextFromImage(imageUri);
      const safeLines = Array.isArray(lines)
        ? lines.filter((l): l is string => typeof l === 'string')
        : [];
      return {
        tokens: tokenizeOcrLines(safeLines),
        engine: 'expo-text-extractor',
        rawLines: safeLines,
      };
    }
  } catch {
    // Native module unavailable or runtime failure → stub.
  }

  // STUB (OCR_ENGINE=stub): no on-device OCR available.
  // Do not call cloud OCR (privacy / cost). UI should fall back to name search.
  return { tokens: [], engine: 'stub', rawLines: [] };
}
