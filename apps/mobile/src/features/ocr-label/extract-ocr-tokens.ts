import { Platform } from 'react-native';

/**
 * OCR engine flag (cuttable stretch).
 * Native OCR package is intentionally not wired in Expo Go MVP —
 * always stub until a dedicated dev client + expo-text-extractor is added.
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
 * MVP: stub only (no native OCR module) — UI falls back to name search.
 * Photo stays on-device; tokens would leave only via match_products when enabled.
 */
export async function extractOcrTokens(_imageUri: string): Promise<OcrExtractResult> {
  // Avoid dynamic import of missing native packages — crashes Metro serializer
  // (path.relative with undefined absolutePath for optional deps).
  void Platform.OS;
  return { tokens: [], engine: 'stub', rawLines: [] };
}
