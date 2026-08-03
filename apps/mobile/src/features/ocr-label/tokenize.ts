/** Max tokens sent to match_products (RPC OCR branch). */
export const MAX_OCR_TOKENS = 24;

/** Align with match_products SQL: length(trim(t)) >= 2 */
export const MIN_TOKEN_LEN = 2;

/**
 * Normalize OCR lines → unique lowercase tokens for word_similarity.
 * Keeps Hangul / alphanumerics; drops pure punctuation and 1-char noise.
 * Never sends full raw OCR blob — tokens only (privacy).
 */
export function tokenizeOcrLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const line of lines) {
    const parts = line
      .split(/[\s,;|/\\·•]+/u)
      .map((p) => p.trim().toLowerCase())
      .filter((p) => p.length >= MIN_TOKEN_LEN)
      .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter((p) => p.length >= MIN_TOKEN_LEN);

    for (const t of parts) {
      if (seen.has(t)) continue;
      seen.add(t);
      out.push(t);
      if (out.length >= MAX_OCR_TOKENS) return out;
    }
  }

  return out;
}
