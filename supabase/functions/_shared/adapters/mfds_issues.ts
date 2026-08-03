/**
 * MFDS issues adapter (fixture + live stub).
 * Live fetch blocked until Phase 0 exit (Track B).
 */

import { createHash } from 'node:crypto';

import { normalizeBarcode } from '../barcodes.ts';
import { hashNormalizedIssue } from './content_hash.ts';
import type {
  IssuesAdapter,
  NormalizedIssue,
  RawRecord,
  SourceSystem,
} from './types.ts';

const SOURCE: SourceSystem = 'mfds_issues';

function asString(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  return s.length > 0 ? s : undefined;
}

function mapIssueType(
  v: unknown,
): NormalizedIssue['issueType'] {
  const s = asString(v)?.toLowerCase() ?? '';
  if (s === 'recall' || s.includes('회수')) return 'recall';
  if (s === 'sales_ban' || s.includes('판매중지') || s.includes('판매 중지')) {
    return 'sales_ban';
  }
  if (
    s === 'non_compliance' ||
    s.includes('부적합') ||
    s.includes('위반')
  ) {
    return 'non_compliance';
  }
  if (s === 'other') return 'other';
  return 'other';
}

function mapStatus(v: unknown): NormalizedIssue['status'] {
  const s = asString(v)?.toLowerCase() ?? 'active';
  if (s === 'resolved' || s === 'active' || s === 'unknown') return s;
  // Korean status hints
  if (s.includes('종료') || s.includes('해제') || s.includes('완료')) {
    return 'resolved';
  }
  return 'active';
}

export function normalizeMfdsIssueRecord(raw: RawRecord): NormalizedIssue | null {
  const payload = raw.payload ?? {};
  const title =
    asString(payload.title) ??
    asString(payload.TITLE) ??
    asString(payload['공표 제목']);
  if (!title) return null;

  const productReportNo =
    asString(payload.productReportNo) ??
    asString(payload.product_report_no) ??
    asString(payload.reportNo) ??
    asString(payload.report_no) ??
    asString(payload.PRDLST_REPORT_NO) ??
    asString(payload.prdlstReportNo);

  const productBarcode = normalizeBarcode(
    asString(payload.productBarcode) ??
      asString(payload.product_barcode) ??
      asString(payload.barcode) ??
      asString(payload.BAR_CD) ??
      asString(payload.bar_cd),
  );

  const productName =
    asString(payload.productName) ??
    asString(payload.product_name) ??
    asString(payload.PRDLST_NM) ??
    asString(payload.prdlstNm);

  const manufacturerName =
    asString(payload.manufacturerName) ??
    asString(payload.manufacturer_name) ??
    asString(payload.BSSH_NM) ??
    asString(payload.bsshNm) ??
    asString(payload.ENTRPS);

  const brandName =
    asString(payload.brandName) ??
    asString(payload.brand_name);

  const summary =
    asString(payload.summary) ??
    asString(payload.SUMMARY);
  const body =
    asString(payload.body) ??
    asString(payload.BODY);
  const sourceUrl =
    asString(payload.sourceUrl) ??
    asString(payload.source_url) ??
    asString(payload.SOURCE_URL);
  const publishedAt =
    asString(payload.publishedAt) ??
    asString(payload.published_at) ??
    asString(payload.PUBLISHED_AT);

  const externalKey =
    asString(payload.externalKey) ??
    asString(payload.external_key) ??
    asString(payload.noticeId) ??
    asString(payload.NOTICE_ID) ??
    raw.sourceRecordId ??
    `comp:${createHash('sha256')
      .update(
        [publishedAt ?? '', title, productReportNo ?? ''].join('|'),
        'utf8',
      )
      .digest('hex')
      .slice(0, 32)}`;

  const issueType = mapIssueType(
    payload.issueType ??
      payload.issue_type ??
      payload.ISSUE_TYPE ??
      payload.TYPE,
  );
  const status = mapStatus(payload.status ?? payload.STATUS);

  const base: NormalizedIssue = {
    externalKey,
    issueType,
    status,
    title,
    summary,
    body,
    sourceUrl,
    publishedAt,
    raw: payload,
    id: asString(payload.id),
    productReportNo,
    productBarcode,
    productName,
    manufacturerName,
    brandName,
  };

  base.contentHash =
    asString(payload.contentHash) ?? hashNormalizedIssue(base);

  return base;
}

export class FixtureMfdsIssuesAdapter implements IssuesAdapter {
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

  normalize(raw: RawRecord): NormalizedIssue | null {
    return normalizeMfdsIssueRecord(raw);
  }
}

export class LiveMfdsIssuesAdapter implements IssuesAdapter {
  readonly source: SourceSystem = SOURCE;

  constructor(private readonly opts: { phase0Exit: boolean }) {}

  async fetchPage(
    _cursor: string | null,
  ): Promise<{ records: RawRecord[]; nextCursor: string | null }> {
    if (!this.opts.phase0Exit) {
      throw new Error(
        'LIVE_MFDS_ISSUES_BLOCKED: Phase 0 counsel exit required (FF_LIVE_MFDS_ISSUES).',
      );
    }
    throw new Error('LIVE_MFDS_ISSUES_NOT_IMPLEMENTED');
  }

  normalize(raw: RawRecord): NormalizedIssue | null {
    return normalizeMfdsIssueRecord(raw);
  }
}

export function fixtureIssueToRaw(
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
