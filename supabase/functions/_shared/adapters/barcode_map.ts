/**
 * P1 barcode_map adapter — secondary source.
 *
 * Merge rules (via merge.ts):
 * - Never wipe claims/ingredients
 * - Fill-empty claims only
 * - May attach source link + fill null barcode/scalars
 * - Same barcode as existing product → merge into that product (unique barcode index)
 */

import { normalizeBarcode } from '../barcodes.ts';
import { hashNormalizedProduct } from './content_hash.ts';
import type {
  CatalogAdapter,
  NormalizedProduct,
  RawRecord,
  SourceSystem,
} from './types.ts';

const SOURCE: SourceSystem = 'barcode_map';

function asString(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  return s.length > 0 ? s : undefined;
}

export function normalizeBarcodeMapRecord(raw: RawRecord): NormalizedProduct | null {
  const payload = raw.payload ?? {};
  const barcode = normalizeBarcode(
    asString(payload.barcode) ??
      asString(payload.BAR_CD) ??
      asString(payload['바코드']),
  );
  if (!barcode) return null;

  const name =
    asString(payload.name) ??
    asString(payload.PRDLST_NM) ??
    asString(payload['품목명']) ??
    `barcode:${barcode}`;

  const manufacturerName =
    asString(payload.manufacturerName) ??
    asString(payload.BSSH_NM);

  const brandName = asString(payload.brandName);
  const reportNo =
    asString(payload.reportNo) ??
    asString(payload.PRDLST_REPORT_NO);

  // Secondary source claims — only used when product has zero claims (fill-empty)
  const claims = Array.isArray(payload.claims)
    ? (payload.claims as Array<Record<string, unknown>>)
        .map((c) => {
          const claimText = asString(c.claimText);
          if (!claimText) return null;
          return {
            claimText,
            claimCode: asString(c.claimCode),
            sourceSystem: SOURCE as SourceSystem,
          };
        })
        .filter((c): c is NonNullable<typeof c> => c != null)
    : [];

  // Optional "spoiler" claim that must NOT replace MFDS claims in fixtures
  if (claims.length === 0 && asString(payload.claimText)) {
    claims.push({
      claimText: asString(payload.claimText)!,
      sourceSystem: SOURCE,
    });
  }

  const externalKey =
    asString(payload.externalKey) ??
    asString(payload.SOURCE_RECORD_ID) ??
    raw.sourceRecordId ??
    `bcmap:${barcode}`;

  const base = {
    name,
    brandName,
    manufacturerName,
    barcode,
    reportNo,
    dailyDoseText: asString(payload.dailyDoseText),
    howToTakeText: asString(payload.howToTakeText),
    timingText: asString(payload.timingText),
    minIntervalHours: undefined as number | undefined,
    form: asString(payload.form),
    claims,
    ingredients: [] as NormalizedProduct['ingredients'],
  };

  return {
    ...base,
    externalKey,
    raw: payload,
    contentHash: hashNormalizedProduct(base),
    isSearchable: true,
    isActive: true,
  };
}

export class FixtureBarcodeMapAdapter implements CatalogAdapter {
  readonly source: SourceSystem = SOURCE;
  private readonly records: RawRecord[];
  private readonly pageSize: number;

  constructor(opts: { records: RawRecord[]; pageSize?: number }) {
    this.records = opts.records;
    this.pageSize = opts.pageSize ?? 100;
  }

  async fetchPage(
    cursor: string | null,
  ): Promise<{ records: RawRecord[]; nextCursor: string | null }> {
    const page = cursor ? Number.parseInt(cursor, 10) || 0 : 0;
    const start = page * this.pageSize;
    const slice = this.records.slice(start, start + this.pageSize);
    const next =
      start + this.pageSize < this.records.length ? String(page + 1) : null;
    return { records: slice, nextCursor: next };
  }

  normalize(raw: RawRecord): NormalizedProduct | null {
    return normalizeBarcodeMapRecord(raw);
  }
}
