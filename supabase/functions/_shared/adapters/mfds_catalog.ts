/**
 * MFDS / 식품안전나라 catalog adapter.
 *
 * Live HTTP is **blocked** until Phase 0 counsel exit (Track B).
 * Fixture mode normalizes scripts/fixtures shapes + MFDS-ish raw payloads.
 */

import { createHash } from 'node:crypto';

import { normalizeBarcode } from '../barcodes.ts';
import { computeDataCompleteness, hashNormalizedProduct } from './content_hash.ts';
import type {
  CatalogAdapter,
  NormalizedClaim,
  NormalizedIngredient,
  NormalizedProduct,
  RawRecord,
  SourceSystem,
} from './types.ts';

const SOURCE: SourceSystem = 'mfds_catalog';

function asString(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  return s.length > 0 ? s : undefined;
}

function asNumber(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** Parse "N시간" style min interval from free text when obvious. */
export function parseMinIntervalHours(
  text: string | undefined,
): number | undefined {
  if (!text) return undefined;
  const m = text.match(/(\d+(?:\.\d+)?)\s*시간/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function compositeExternalKeyStable(parts: {
  name: string;
  manufacturerName?: string;
  barcode?: string;
}): string {
  const material = [
    parts.name.trim().toLowerCase(),
    (parts.manufacturerName ?? '').trim().toLowerCase(),
    parts.barcode ?? '',
  ].join('|');
  const hex = createHash('sha256').update(material, 'utf8').digest('hex').slice(0, 32);
  return `comp:${hex}`;
}

export function resolveExternalKey(input: {
  sourceRecordId?: string;
  reportNo?: string;
  barcode?: string;
  name: string;
  manufacturerName?: string;
  /** When report_no is known non-unique in batch, force composite. */
  reportNoUnique?: boolean;
}): string {
  if (input.sourceRecordId && input.sourceRecordId.trim()) {
    return input.sourceRecordId.trim();
  }
  if (input.reportNo) {
    if (input.reportNoUnique === false && input.barcode) {
      return `${input.reportNo}:${input.barcode}`;
    }
    if (input.reportNoUnique !== false) {
      // Default until batch uniqueness known: use report_no alone only when no barcode
      // conflict risk; fixtures prefer explicit SOURCE_RECORD_ID.
      if (input.barcode) {
        return `${input.reportNo}:${input.barcode}`;
      }
      return input.reportNo;
    }
  }
  return compositeExternalKeyStable({
    name: input.name,
    manufacturerName: input.manufacturerName,
    barcode: input.barcode,
  });
}

function mapClaims(payload: Record<string, unknown>): NormalizedClaim[] {
  const out: NormalizedClaim[] = [];

  // Fixture-normalized shape
  if (Array.isArray(payload.claims)) {
    for (const c of payload.claims) {
      if (!c || typeof c !== 'object') continue;
      const row = c as Record<string, unknown>;
      const claimText = asString(row.claimText ?? row.claim_text);
      if (!claimText) continue;
      out.push({
        claimText,
        claimCode: asString(row.claimCode ?? row.claim_code),
        sourceSystem: SOURCE,
      });
    }
    return out;
  }

  // MFDS-ish free fields
  const functional =
    asString(payload['기능성 내용']) ??
    asString(payload['기능성']) ??
    asString(payload.PRIMARY_FNCLTY) ??
    asString(payload.fnclty) ??
    asString(payload.claim_text);
  if (functional) {
    out.push({ claimText: functional, sourceSystem: SOURCE });
  }
  return out;
}

function mapIngredients(payload: Record<string, unknown>): NormalizedIngredient[] {
  if (Array.isArray(payload.ingredients)) {
    const out: NormalizedIngredient[] = [];
    for (const i of payload.ingredients) {
      if (!i || typeof i !== 'object') continue;
      const row = i as Record<string, unknown>;
      const name = asString(row.name);
      if (!name) continue;
      out.push({
        name,
        amountValue: asNumber(row.amountValue ?? row.amount_value),
        amountUnit: asString(row.amountUnit ?? row.amount_unit),
        amountText: asString(row.amountText ?? row.amount_text),
        isPrimary: typeof row.isPrimary === 'boolean'
          ? row.isPrimary
          : typeof row.is_primary === 'boolean'
            ? row.is_primary
            : undefined,
      });
    }
    return out;
  }

  const rawIng =
    asString(payload['기능성 원료']) ??
    asString(payload['주원료']) ??
    asString(payload.PRIMARY_RAWMTRL);
  if (!rawIng) return [];
  // Best-effort split on common separators; free-text may remain one row.
  const parts = rawIng.split(/[,\n;/]|·/).map((s) => s.trim()).filter(Boolean);
  return parts.map((name, idx) => ({
    name,
    isPrimary: idx === 0,
  }));
}

/**
 * Normalize an MFDS catalog raw record or a fixture NormalizedProduct-shaped payload.
 */
export function normalizeMfdsCatalogRecord(raw: RawRecord): NormalizedProduct | null {
  if (raw.source !== 'mfds_catalog' && raw.source !== 'manual') {
    // barcode_map has its own adapter; ignore here
  }
  const payload = raw.payload ?? {};

  // Already-normalized fixture product embedded as payload
  const name =
    asString(payload.name) ??
    asString(payload.PRDLST_NM) ??
    asString(payload['품목명']);
  if (!name) return null;

  const manufacturerName =
    asString(payload.manufacturerName) ??
    asString(payload.BSSH_NM) ??
    asString(payload['업소명']);

  const brandName =
    asString(payload.brandName) ??
    asString(payload.brand_name) ??
    asString(payload['브랜드']);

  const reportNo =
    asString(payload.reportNo) ??
    asString(payload.report_no) ??
    asString(payload.PRDLST_REPORT_NO) ??
    asString(payload['품목제조신고번호']);

  const barcode = normalizeBarcode(
    asString(payload.barcode) ??
      asString(payload.BAR_CD) ??
      asString(payload['바코드']),
  );

  const dailyDoseText =
    asString(payload.dailyDoseText) ??
    asString(payload.daily_dose_text) ??
    asString(payload['1일 섭취량']) ??
    asString(payload.NTK_MTHD);

  const howToTakeText =
    asString(payload.howToTakeText) ??
    asString(payload.how_to_take_text) ??
    asString(payload['섭취방법']);

  const timingText =
    asString(payload.timingText) ??
    asString(payload.timing_text) ??
    asString(payload['섭취 시 주의사항']);

  const minIntervalHours =
    asNumber(payload.minIntervalHours) ??
    asNumber(payload.min_interval_hours) ??
    parseMinIntervalHours(timingText);

  const form =
    asString(payload.form) ??
    asString(payload['제형']) ??
    asString(payload['성상']);

  const claims = mapClaims(payload);
  const ingredients = mapIngredients(payload);

  // Free-text blob strategy: if no structured claims but a blob field exists
  if (claims.length === 0) {
    const blob =
      asString(payload.freeTextBlob) ??
      asString(payload.CSTDY_MTHD) ??
      asString(payload.IFTKN_ATENT_MATR);
    if (blob) {
      claims.push({ claimText: blob, sourceSystem: SOURCE });
    }
  }

  const externalKey =
    asString(payload.externalKey) ??
    asString(payload.external_key) ??
    asString(payload.SOURCE_RECORD_ID) ??
    raw.sourceRecordId ??
    resolveExternalKey({
      reportNo,
      barcode,
      name,
      manufacturerName,
    });

  const base = {
    name,
    brandName,
    manufacturerName,
    barcode,
    reportNo,
    dailyDoseText,
    howToTakeText,
    timingText,
    minIntervalHours,
    form,
    claims,
    ingredients,
  };

  // Always recompute via normative algorithm (fixture hashes are illustrative).
  const contentHash = hashNormalizedProduct(base);

  const dataCompleteness =
    asNumber(payload.dataCompleteness) ??
    asNumber(payload.data_completeness) ??
    computeDataCompleteness(base);

  const isSearchable =
    typeof payload.isSearchable === 'boolean'
      ? payload.isSearchable
      : dataCompleteness >= 30;

  const product: NormalizedProduct = {
    ...base,
    externalKey,
    raw: payload,
    contentHash,
    dataCompleteness,
    isSearchable,
    isActive:
      typeof payload.isActive === 'boolean' ? payload.isActive : true,
    id: asString(payload.id),
    fixtureTag: asString(payload.fixtureTag),
  };

  return product;
}

export interface FixtureCatalogOptions {
  /** Full list of raw records or normalized products as RawRecord. */
  records: RawRecord[];
  pageSize?: number;
}

/**
 * Offline / fixture catalog adapter — no network.
 * Cursor is a decimal page offset string ("0", "1", ...).
 */
export class FixtureMfdsCatalogAdapter implements CatalogAdapter {
  readonly source: SourceSystem = SOURCE;
  private readonly records: RawRecord[];
  private readonly pageSize: number;

  constructor(opts: FixtureCatalogOptions) {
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
    return normalizeMfdsCatalogRecord(raw);
  }
}

/**
 * Live MFDS adapter stub — throws unless Phase 0 exit flag is set.
 * Daily catalog-sync must not call live without counsel exit.
 */
export class LiveMfdsCatalogAdapter implements CatalogAdapter {
  readonly source: SourceSystem = SOURCE;

  constructor(
    private readonly opts: {
      /** Must be true only after Phase 0 counsel exit. */
      phase0Exit: boolean;
      pageSize?: number;
      /** Reserved for future OpenAPI base URL */
      baseUrl?: string;
    },
  ) {}

  async fetchPage(
    _cursor: string | null,
  ): Promise<{ records: RawRecord[]; nextCursor: string | null }> {
    if (!this.opts.phase0Exit) {
      throw new Error(
        'LIVE_MFDS_BLOCKED: Track B catalog fetch requires Phase 0 counsel exit (FF_LIVE_MFDS_CATALOG). Use fixture seed instead.',
      );
    }
    throw new Error(
      'LIVE_MFDS_NOT_IMPLEMENTED: Phase 0 exit recorded but live OpenAPI client is not wired in PR3.',
    );
  }

  normalize(raw: RawRecord): NormalizedProduct | null {
    return normalizeMfdsCatalogRecord(raw);
  }
}

/** Convert fixture NormalizedProduct JSON row → RawRecord for adapter pipeline. */
export function fixtureProductToRaw(
  row: Record<string, unknown>,
  fetchedAt = new Date().toISOString(),
): RawRecord {
  return {
    source: SOURCE,
    sourceRecordId: String(
      row.externalKey ?? row.external_key ?? row.id ?? 'unknown',
    ),
    payload: row,
    fetchedAt,
  };
}
