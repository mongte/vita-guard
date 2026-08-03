/**
 * Issue → product linking state machine (design § Issue linking, KD23/KD25).
 *
 * Order per issue:
 *  1. exact_report_no  confidence 0.95  → confirmed, push if ≥0.95
 *  2. exact_barcode    confidence 0.99  → confirmed, push if ≥0.99
 *  3. name_brand       0.50–0.85        → possible if ≥0.80 + manufacturer match; else ops_only
 *  4. llm              flag only        → ops_only / hidden (not implemented MVP)
 *  5. manual           1.0 fixed        → confirmed, push always (ops script)
 *
 * User-facing Possible requires manufacturer_matched=true.
 * name_brand rows with manufacturer_matched=false are ops-only (not RPC Possible).
 */

import { normalizeBarcode } from '../barcodes.ts';
import type {
  IssueLinkMethod,
  NormalizedIssue,
  PlannedIssueLink,
  ProductLinkCandidate,
  TrustTier,
} from './types.ts';

export const CONFIDENCE_REPORT_NO = 0.95;
export const CONFIDENCE_BARCODE = 0.99;
export const CONFIDENCE_MANUAL = 1.0;
export const NAME_BRAND_POSSIBLE_MIN = 0.8;
export const NAME_BRAND_OPS_MIN = 0.5;

/** Strip common legal suffixes / punctuation for manufacturer compare. */
export function normalizeManufacturer(value: string | null | undefined): string {
  if (value == null) return '';
  return String(value)
    .toLowerCase()
    .replace(/\(주\)|\(유\)|주식회사|유한회사|㈜|㈔/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function normalizeName(value: string | null | undefined): string {
  if (value == null) return '';
  return String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bigram Dice coefficient in [0,1]. Empty → 0. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const bigrams = (s: string): Map<string, number> => {
    const m = new Map<string, number>();
    if (s.length < 2) {
      m.set(s, 1);
      return m;
    }
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };

  const A = bigrams(na.replace(/\s/g, ''));
  const B = bigrams(nb.replace(/\s/g, ''));
  if (A.size === 0 || B.size === 0) return 0;

  let intersection = 0;
  let sizeA = 0;
  let sizeB = 0;
  for (const c of A.values()) sizeA += c;
  for (const c of B.values()) sizeB += c;
  for (const [g, ca] of A) {
    const cb = B.get(g);
    if (cb) intersection += Math.min(ca, cb);
  }
  return (2 * intersection) / (sizeA + sizeB);
}

/** True when manufacturers match (normalized equality or high name sim). */
export function manufacturerMatched(
  issueMfr: string | null | undefined,
  productMfr: string | null | undefined,
): boolean {
  const a = normalizeManufacturer(issueMfr);
  const b = normalizeManufacturer(productMfr);
  if (!a || !b) return false;
  if (a === b) return true;
  // High similarity fallback for slight spelling variants
  return nameSimilarity(a, b) >= 0.9;
}

export function isPushEligible(
  method: IssueLinkMethod,
  confidence: number,
): boolean {
  if (method === 'manual') return true;
  if (method === 'exact_report_no') return confidence >= CONFIDENCE_REPORT_NO;
  if (method === 'exact_barcode') return confidence >= CONFIDENCE_BARCODE;
  return false; // name_brand, llm — never auto-push (KD23)
}

export function trustTierFor(
  method: IssueLinkMethod,
  confidence: number,
  mfrMatched: boolean,
): TrustTier {
  if (method === 'manual') return 'confirmed';
  if (method === 'exact_report_no' && confidence >= CONFIDENCE_REPORT_NO) {
    return 'confirmed';
  }
  if (method === 'exact_barcode' && confidence >= CONFIDENCE_BARCODE) {
    return 'confirmed';
  }
  if (
    method === 'name_brand' &&
    confidence >= NAME_BRAND_POSSIBLE_MIN &&
    mfrMatched
  ) {
    return 'possible';
  }
  return 'ops_only';
}

function buildLink(partial: {
  productId: string;
  issueExternalKey: string;
  issueId?: string;
  linkMethod: IssueLinkMethod;
  confidence: number;
  manufacturerMatched: boolean;
  nameSimilarity?: number;
  note?: string;
}): PlannedIssueLink {
  const trustTier = trustTierFor(
    partial.linkMethod,
    partial.confidence,
    partial.manufacturerMatched,
  );
  return {
    productId: partial.productId,
    issueExternalKey: partial.issueExternalKey,
    issueId: partial.issueId,
    linkMethod: partial.linkMethod,
    confidence: partial.confidence,
    manufacturerMatched: partial.manufacturerMatched,
    trustTier,
    pushEligible: isPushEligible(partial.linkMethod, partial.confidence),
    nameSimilarity: partial.nameSimilarity,
    note: partial.note,
  };
}

/**
 * Plan product links for one normalized issue against a product catalog slice.
 * Stops at first successful method tier (report_no → barcode → name_brand).
 * Fan-out allowed for exact_report_no / exact_barcode (all matches linked).
 */
export function planLinksForIssue(
  issue: NormalizedIssue,
  products: ProductLinkCandidate[],
): PlannedIssueLink[] {
  const externalKey = issue.externalKey;

  // 1) exact_report_no
  const reportNo = (issue.productReportNo ?? '').trim();
  if (reportNo) {
    const hits = products.filter(
      (p) => (p.reportNo ?? '').trim() === reportNo,
    );
    if (hits.length > 0) {
      return hits.map((p) =>
        buildLink({
          productId: p.id,
          issueExternalKey: externalKey,
          issueId: issue.id,
          linkMethod: 'exact_report_no',
          confidence: CONFIDENCE_REPORT_NO,
          manufacturerMatched: true,
          note: 'exact report_no match',
        }),
      );
    }
  }

  // 2) exact_barcode
  const barcode = normalizeBarcode(issue.productBarcode);
  if (barcode) {
    const hits = products.filter(
      (p) => normalizeBarcode(p.barcode ?? undefined) === barcode,
    );
    if (hits.length > 0) {
      return hits.map((p) =>
        buildLink({
          productId: p.id,
          issueExternalKey: externalKey,
          issueId: issue.id,
          linkMethod: 'exact_barcode',
          confidence: CONFIDENCE_BARCODE,
          manufacturerMatched: true,
          note: 'exact barcode match',
        }),
      );
    }
  }

  // 3) name_brand (+ manufacturer for Possible)
  const issueName = issue.productName ?? '';
  if (!normalizeName(issueName)) {
    return [];
  }

  const scored: Array<{
    product: ProductLinkCandidate;
    sim: number;
    mfr: boolean;
  }> = [];

  for (const p of products) {
    const nameSim = nameSimilarity(issueName, p.name);
    const brandSim = p.brandName
      ? nameSimilarity(issueName, p.brandName)
      : 0;
    const issueBrand = issue.brandName
      ? nameSimilarity(issue.brandName, p.brandName ?? p.name)
      : 0;
    const sim = Math.max(nameSim, brandSim, issueBrand);
    if (sim < NAME_BRAND_OPS_MIN) continue;
    const mfr = manufacturerMatched(
      issue.manufacturerName,
      p.manufacturerName,
    );
    scored.push({ product: p, sim, mfr });
  }

  if (scored.length === 0) return [];

  // Prefer highest similarity; keep all ≥ POSSIBLE_MIN with mfr for Possible fan-in,
  // or best ops-only candidate for review queue.
  scored.sort((a, b) => b.sim - a.sim);

  const possible = scored.filter(
    (s) => s.sim >= NAME_BRAND_POSSIBLE_MIN && s.mfr,
  );
  if (possible.length > 0) {
    return possible.map((s) =>
      buildLink({
        productId: s.product.id,
        issueExternalKey: externalKey,
        issueId: issue.id,
        linkMethod: 'name_brand',
        confidence: Math.min(0.85, Math.max(NAME_BRAND_POSSIBLE_MIN, s.sim)),
        manufacturerMatched: true,
        nameSimilarity: s.sim,
        note: 'name_brand ≥0.80 + manufacturer match',
      }),
    );
  }

  // Best ops-only (hidden) — single candidate for ops queue
  const best = scored[0]!;
  return [
    buildLink({
      productId: best.product.id,
      issueExternalKey: externalKey,
      issueId: issue.id,
      linkMethod: 'name_brand',
      confidence: Math.min(0.85, Math.max(NAME_BRAND_OPS_MIN, best.sim)),
      manufacturerMatched: best.mfr,
      nameSimilarity: best.sim,
      note: best.mfr
        ? 'name_brand <0.80 (ops_only)'
        : 'name_brand without manufacturer match (ops_only)',
    }),
  ];
}

/** Ops path: manual link always confidence 1.0, confirmed, push-eligible. */
export function planManualLink(opts: {
  productId: string;
  issueId: string;
  issueExternalKey?: string;
}): PlannedIssueLink {
  return buildLink({
    productId: opts.productId,
    issueExternalKey: opts.issueExternalKey ?? opts.issueId,
    issueId: opts.issueId,
    linkMethod: 'manual',
    confidence: CONFIDENCE_MANUAL,
    manufacturerMatched: true,
    note: 'ops manual link',
  });
}

/** True when link should be written as user-facing or ops review row. */
export function shouldPersistLink(link: PlannedIssueLink): boolean {
  // Persist confirmed + possible always; ops_only for audit/review queue.
  return (
    link.trustTier === 'confirmed' ||
    link.trustTier === 'possible' ||
    link.trustTier === 'ops_only'
  );
}
