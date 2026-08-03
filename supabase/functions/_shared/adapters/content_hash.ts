/**
 * Normative content_hash (design § content_hash algorithm).
 *
 * 1. Ingest-owned fields only (not raw, timestamps, externalKey, id).
 * 2. Canonicalize: trim strings; empty → omit; numbers as fixed decimal
 *    strings without trailing zeros; recursive sorted keys; pre-sorted arrays.
 * 3. JSON.stringify (UTF-8, compact).
 * 4. SHA-256 hex → products.content_hash.
 */

import { createHash } from 'node:crypto';

import type {
  NormalizedClaim,
  NormalizedIngredient,
  NormalizedProduct,
} from './types.ts';

function trimOrOmit(value: unknown): string | undefined {
  if (value == null) return undefined;
  const s = String(value).trim();
  return s.length > 0 ? s : undefined;
}

/** Fixed decimal string without trailing zeros (design). */
export function formatFixedNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  // Avoid float noise: use up to 10 fractional digits then strip.
  const s = n.toFixed(10).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const v = obj[key];
      if (v === undefined) continue;
      out[key] = sortKeysDeep(v);
    }
    return out;
  }
  return value;
}

function claimKey(c: { claimText?: string; claimCode?: string }): [string, string] {
  return [c.claimText ?? '', c.claimCode ?? ''];
}

function ingredientKey(i: { name?: string; amountText?: string }): [string, string] {
  return [(i.name ?? '').toLowerCase(), i.amountText ?? ''];
}

/**
 * Build the canonical ingest-owned object used for hashing.
 * Exported for unit tests / debugging.
 */
export function buildHashPayload(
  p: Pick<
    NormalizedProduct,
    | 'name'
    | 'brandName'
    | 'manufacturerName'
    | 'barcode'
    | 'reportNo'
    | 'dailyDoseText'
    | 'howToTakeText'
    | 'timingText'
    | 'minIntervalHours'
    | 'form'
    | 'claims'
    | 'ingredients'
  >,
): Record<string, unknown> {
  const claims = [...(p.claims ?? [])]
    .map((c: NormalizedClaim) => {
      const row: Record<string, unknown> = {};
      const claimText = trimOrOmit(c.claimText);
      if (claimText) row.claimText = claimText;
      const claimCode = trimOrOmit(c.claimCode);
      if (claimCode) row.claimCode = claimCode;
      // sourceSystem is attribution, not product identity content — excluded from hash.
      return row;
    })
    .filter((c) => typeof c.claimText === 'string')
    .sort((a, b) => {
      const [at, ac] = claimKey(a as { claimText?: string; claimCode?: string });
      const [bt, bc] = claimKey(b as { claimText?: string; claimCode?: string });
      return at < bt ? -1 : at > bt ? 1 : ac < bc ? -1 : ac > bc ? 1 : 0;
    });

  const ingredients = [...(p.ingredients ?? [])]
    .map((i: NormalizedIngredient) => {
      const row: Record<string, unknown> = {};
      const name = trimOrOmit(i.name);
      if (name) row.name = name;
      if (i.amountValue != null && Number.isFinite(i.amountValue)) {
        row.amountValue = formatFixedNumber(i.amountValue);
      }
      const amountUnit = trimOrOmit(i.amountUnit);
      if (amountUnit) row.amountUnit = amountUnit;
      const amountText = trimOrOmit(i.amountText);
      if (amountText) row.amountText = amountText;
      if (typeof i.isPrimary === 'boolean') row.isPrimary = i.isPrimary;
      return row;
    })
    .filter((i) => typeof i.name === 'string')
    .sort((a, b) => {
      const [an, at] = ingredientKey(a as { name?: string; amountText?: string });
      const [bn, bt] = ingredientKey(b as { name?: string; amountText?: string });
      return an < bn ? -1 : an > bn ? 1 : at < bt ? -1 : at > bt ? 1 : 0;
    });

  const payload: Record<string, unknown> = {};

  const name = trimOrOmit(p.name);
  if (name) payload.name = name;

  const brandName = trimOrOmit(p.brandName);
  if (brandName) payload.brandName = brandName;

  const manufacturerName = trimOrOmit(p.manufacturerName);
  if (manufacturerName) payload.manufacturerName = manufacturerName;

  const barcode = trimOrOmit(p.barcode);
  if (barcode) payload.barcode = barcode;

  const reportNo = trimOrOmit(p.reportNo);
  if (reportNo) payload.reportNo = reportNo;

  const dailyDoseText = trimOrOmit(p.dailyDoseText);
  if (dailyDoseText) payload.dailyDoseText = dailyDoseText;

  const howToTakeText = trimOrOmit(p.howToTakeText);
  if (howToTakeText) payload.howToTakeText = howToTakeText;

  const timingText = trimOrOmit(p.timingText);
  if (timingText) payload.timingText = timingText;

  if (p.minIntervalHours != null && Number.isFinite(p.minIntervalHours)) {
    payload.minIntervalHours = formatFixedNumber(p.minIntervalHours);
  }

  const form = trimOrOmit(p.form);
  if (form) payload.form = form;

  payload.claims = claims;
  payload.ingredients = ingredients;

  return sortKeysDeep(payload) as Record<string, unknown>;
}

export function hashNormalizedProduct(
  p: Pick<
    NormalizedProduct,
    | 'name'
    | 'brandName'
    | 'manufacturerName'
    | 'barcode'
    | 'reportNo'
    | 'dailyDoseText'
    | 'howToTakeText'
    | 'timingText'
    | 'minIntervalHours'
    | 'form'
    | 'claims'
    | 'ingredients'
  >,
): string {
  const canonical = buildHashPayload(p);
  const json = JSON.stringify(canonical);
  return createHash('sha256').update(json, 'utf8').digest('hex');
}

/**
 * Hash for issue identity content (not raw, timestamps, externalKey, id).
 * Used for reopen predicate: content_hash changed → re-enqueue Confirmed.
 */
export function hashNormalizedIssue(issue: {
  issueType?: string;
  status?: string;
  title?: string;
  summary?: string;
  body?: string;
  sourceUrl?: string;
  publishedAt?: string;
  productReportNo?: string;
  productBarcode?: string;
  productName?: string;
  manufacturerName?: string;
}): string {
  const payload: Record<string, unknown> = {};
  const issueType = trimOrOmit(issue.issueType);
  if (issueType) payload.issueType = issueType;
  const status = trimOrOmit(issue.status);
  if (status) payload.status = status;
  const title = trimOrOmit(issue.title);
  if (title) payload.title = title;
  const summary = trimOrOmit(issue.summary);
  if (summary) payload.summary = summary;
  const body = trimOrOmit(issue.body);
  if (body) payload.body = body;
  const sourceUrl = trimOrOmit(issue.sourceUrl);
  if (sourceUrl) payload.sourceUrl = sourceUrl;
  const publishedAt = trimOrOmit(issue.publishedAt);
  if (publishedAt) payload.publishedAt = publishedAt;
  const productReportNo = trimOrOmit(issue.productReportNo);
  if (productReportNo) payload.productReportNo = productReportNo;
  const productBarcode = trimOrOmit(issue.productBarcode);
  if (productBarcode) payload.productBarcode = productBarcode;
  const productName = trimOrOmit(issue.productName);
  if (productName) payload.productName = productName;
  const manufacturerName = trimOrOmit(issue.manufacturerName);
  if (manufacturerName) payload.manufacturerName = manufacturerName;

  const canonical = sortKeysDeep(payload);
  return createHash('sha256')
    .update(JSON.stringify(canonical), 'utf8')
    .digest('hex');
}

/** Completeness heuristic from Phase 0 audit (0–100). */
export function computeDataCompleteness(p: {
  name?: string;
  manufacturerName?: string;
  reportNo?: string;
  claims?: unknown[];
  ingredients?: Array<{ isPrimary?: boolean }>;
  dailyDoseText?: string;
  howToTakeText?: string;
  timingText?: string;
  barcode?: string;
}): number {
  let score = 0;
  if (trimOrOmit(p.name) && trimOrOmit(p.manufacturerName)) score += 25;
  if (trimOrOmit(p.reportNo)) score += 20;
  if ((p.claims?.length ?? 0) >= 1) score += 15;
  if ((p.ingredients ?? []).some((i) => i.isPrimary)) score += 15;
  if (trimOrOmit(p.dailyDoseText)) score += 10;
  if (trimOrOmit(p.howToTakeText) || trimOrOmit(p.timingText)) score += 10;
  if (trimOrOmit(p.barcode)) score += 5;
  return Math.min(100, score);
}
