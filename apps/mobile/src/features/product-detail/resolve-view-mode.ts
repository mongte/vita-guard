/**
 * Pure helpers for product detail presentation mode (summary | detail).
 * No React — unit-tested from scripts/test-product-view-mode.ts.
 *
 * Precedence (KD / design-product-summary-detail-toggle):
 *   explicit view ∈ {summary, detail}  →  use it
 *   else if issueId present            →  detail
 *   else                               →  summary
 */

export type ProductViewMode = 'summary' | 'detail';

/** Optional analytics entry source — does not affect mode resolution. */
export type ProductViewFrom = 'scan' | 'search' | 'push' | 'link' | 'unknown';

/** Normalize expo-router query params (string | string[] | null | undefined). */
export function normalizeQueryParam(
  v?: string | string[] | null,
): string | undefined {
  if (v == null) return undefined;
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Resolve initial / current product view mode from route search params.
 * Explicit `view=summary|detail` always wins over `issueId`.
 */
export function resolveInitialView(opts: {
  viewParam?: string | string[] | null;
  issueId?: string | string[] | null;
}): ProductViewMode {
  const view = normalizeQueryParam(opts.viewParam);
  if (view === 'summary' || view === 'detail') return view;
  const issueId = normalizeQueryParam(opts.issueId);
  if (issueId) return 'detail';
  return 'summary';
}

/** Parse `?view=` only; invalid → null (caller applies entry default). */
export function parseViewParam(
  raw?: string | string[] | null,
): ProductViewMode | null {
  const v = normalizeQueryParam(raw);
  if (v === 'summary' || v === 'detail') return v;
  return null;
}

/** Parse optional `?from=` analytics param. */
export function parseFromParam(
  raw?: string | string[] | null,
): ProductViewFrom {
  const v = normalizeQueryParam(raw);
  if (v === 'scan' || v === 'search' || v === 'push' || v === 'link') return v;
  return 'unknown';
}
