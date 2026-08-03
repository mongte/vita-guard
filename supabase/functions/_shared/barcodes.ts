/**
 * Barcode normalize — shared semantics with SQL public.normalize_barcode(text):
 *   nullif(regexp_replace(coalesce(input, ''), '\D', '', 'g'), '')
 */

export function normalizeBarcode(input: string | null | undefined): string | undefined {
  if (input == null) return undefined;
  const digits = String(input).replace(/\D/g, '');
  return digits.length > 0 ? digits : undefined;
}
