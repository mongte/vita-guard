/**
 * Barcode normalize — shared semantics with SQL public.normalize_barcode(text):
 *   nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '')
 * and supabase/functions/_shared/barcodes.ts.
 */
export function normalizeBarcode(input: string | null | undefined): string | null {
  if (input == null) return null;
  const digits = String(input).replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}
