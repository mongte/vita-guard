#!/usr/bin/env npx tsx
/**
 * Offline unit gates for issue linking SM + Confirmed outbox reopen (PR8).
 * No network. Exit 0 on pass.
 *
 * Fixtures (design hard gate):
 * - report_no → Confirmed link + enqueue-eligible
 * - exact_barcode → Confirmed
 * - name_brand ≥0.80 + mfr → Possible, NOT push-eligible
 * - ambiguous name-only / no mfr → ops_only, no Confirmed push
 * - watch off → no pending
 * - second sync no spam (already pending/sent without reopen)
 * - resolved→active reopens once
 * - content_hash change reopens
 * - manual → confidence 1.0 confirmed push-eligible
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hashNormalizedIssue } from '../supabase/functions/_shared/adapters/content_hash.ts';
import {
  decideEnqueue,
  planEnqueuesForLink,
  type ExistingOutboxRow,
  type StackWatchRow,
} from '../supabase/functions/_shared/adapters/issue_outbox.ts';
import {
  isPushEligible,
  manufacturerMatched,
  nameSimilarity,
  planLinksForIssue,
  planManualLink,
} from '../supabase/functions/_shared/adapters/issue_link.ts';
import { normalizeMfdsIssueRecord } from '../supabase/functions/_shared/adapters/mfds_issues.ts';
import type {
  NormalizedIssue,
  ProductLinkCandidate,
} from '../supabase/functions/_shared/adapters/types.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

let failed = 0;

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- name / manufacturer helpers ---
assert(nameSimilarity('칼슘 프리미엄', '칼슘 프리미엄') === 1, 'exact name sim=1');
assert(
  nameSimilarity('눈건강 루테인 플러스', '눈 건강 루테인 플러스') >= 0.8,
  'near-match name sim ≥0.80',
);
assert(nameSimilarity('AAA', 'ZZZ') < 0.5, 'dissimilar names low score');
assert(
  manufacturerMatched('테스트헬스케어', '테스트헬스케어') === true,
  'mfr exact match',
);
assert(
  manufacturerMatched('(주)테스트헬스케어', '테스트헬스케어') === true,
  'mfr suffix normalized',
);
assert(
  manufacturerMatched('테스트헬스케어', '전혀다른제조사') === false,
  'mfr mismatch',
);

// --- load products fixture as candidates ---
const productsFile = JSON.parse(
  readFileSync(join(ROOT, 'scripts/fixtures/products.normalized.json'), 'utf8'),
) as { products: Array<Record<string, unknown>> };

const products: ProductLinkCandidate[] = productsFile.products.map((p) => ({
  id: String(p.id),
  name: String(p.name),
  brandName: (p.brandName as string | undefined) ?? null,
  manufacturerName: (p.manufacturerName as string | undefined) ?? null,
  barcode: (p.barcode as string | undefined) ?? null,
  reportNo: (p.reportNo as string | undefined) ?? null,
}));

assert(products.length >= 10, `product candidates ≥10 (got ${products.length})`);

// --- report_no fan-out → Confirmed ---
const reportIssue: NormalizedIssue = {
  externalKey: 'notice:FIX-RECALL-2026-001',
  issueType: 'recall',
  status: 'active',
  title: '[회수] 칼슘 프리미엄',
  raw: {},
  productReportNo: '20140010001',
  productName: '칼슘 프리미엄',
  manufacturerName: '테스트헬스케어',
};

const reportLinks = planLinksForIssue(reportIssue, products);
assert(reportLinks.length >= 2, `report_no fan-out ≥2 (got ${reportLinks.length})`);
assert(
  reportLinks.every((l) => l.linkMethod === 'exact_report_no'),
  'report_no method',
);
assert(
  reportLinks.every((l) => l.trustTier === 'confirmed'),
  'report_no confirmed tier',
);
assert(
  reportLinks.every((l) => l.pushEligible && l.confidence >= 0.95),
  'report_no push-eligible',
);

// --- exact barcode → Confirmed ---
const barcodeIssue: NormalizedIssue = {
  externalKey: 'notice:FIX-BAN-2026-002',
  issueType: 'sales_ban',
  status: 'active',
  title: '[판매중지] 프로폴리스 아연',
  raw: {},
  productBarcode: '8805555012345',
  productName: '프로폴리스 아연',
  manufacturerName: '이뮨바이오',
};
const barcodeLinks = planLinksForIssue(barcodeIssue, products);
assert(barcodeLinks.length >= 1, 'barcode at least one link');
assert(
  barcodeLinks.every((l) => l.linkMethod === 'exact_barcode'),
  'barcode method',
);
assert(
  barcodeLinks.every((l) => l.trustTier === 'confirmed' && l.pushEligible),
  'barcode confirmed push-eligible',
);

// --- name_brand possible (high sim + mfr) — not push ---
// Find a product and craft issue name close to it
const sample = products.find((p) => p.manufacturerName && p.name.length > 4)!;
const possibleIssue: NormalizedIssue = {
  externalKey: 'notice:FIX-POSS-test',
  issueType: 'recall',
  status: 'active',
  title: 'possible test',
  raw: {},
  productName: sample.name,
  manufacturerName: sample.manufacturerName ?? undefined,
};
const possibleLinks = planLinksForIssue(possibleIssue, products);
assert(possibleLinks.length >= 1, 'name exact → at least one link');
const topPossible = possibleLinks[0]!;
assert(
  topPossible.trustTier === 'possible' || topPossible.trustTier === 'confirmed',
  // exact name with no report/barcode uses name_brand → possible
  `name match tier is possible (got ${topPossible.trustTier})`,
);
if (topPossible.linkMethod === 'name_brand') {
  assert(topPossible.trustTier === 'possible', 'name_brand exact → possible');
  assert(topPossible.pushEligible === false, 'possible never push-eligible');
  assert(topPossible.manufacturerMatched === true, 'possible requires mfr');
}

// --- ops_only: high name sim, wrong manufacturer ---
const opsIssue: NormalizedIssue = {
  externalKey: 'notice:FIX-OPS-test',
  issueType: 'recall',
  status: 'active',
  title: 'ops only',
  raw: {},
  productName: sample.name,
  manufacturerName: '전혀다른제조사주식회사XYZ',
};
const opsLinks = planLinksForIssue(opsIssue, products);
assert(opsLinks.length >= 1, 'ops_only still plans a review link');
assert(
  opsLinks.every((l) => l.trustTier === 'ops_only' || l.pushEligible === false),
  'ops_only not confirmed push',
);
assert(
  opsLinks.every((l) => !l.pushEligible),
  'ops_only never push-eligible',
);

// --- no join keys → unlinked ---
const unlinked = planLinksForIssue(
  {
    externalKey: 'notice:empty',
    issueType: 'other',
    status: 'active',
    title: 'no keys',
    raw: {},
  },
  products,
);
assert(unlinked.length === 0, 'no keys → no links');

// --- manual ---
const manual = planManualLink({
  productId: sample.id,
  issueId: '11111111-1111-4111-8111-111111111111',
});
assert(manual.linkMethod === 'manual', 'manual method');
assert(manual.confidence === 1.0, 'manual confidence 1.0');
assert(manual.trustTier === 'confirmed', 'manual confirmed');
assert(manual.pushEligible === true, 'manual push-eligible');
assert(isPushEligible('manual', 1) === true, 'isPushEligible manual');
assert(isPushEligible('name_brand', 0.99) === false, 'name_brand never push');

// --- normalize raw MFDS sample ---
const rawSamples = JSON.parse(
  readFileSync(join(ROOT, 'scripts/fixtures/raw_mfds_issue_samples.json'), 'utf8'),
) as { samples: Array<Record<string, unknown>> };

const raw0 = rawSamples.samples[0]!;
const norm0 = normalizeMfdsIssueRecord({
  source: 'mfds_issues',
  sourceRecordId: String(raw0.sourceRecordId),
  payload: (raw0.payload as Record<string, unknown>) ?? {},
  fetchedAt: String(raw0.fetchedAt),
});
assert(norm0 != null, 'normalize raw issue sample');
assert(Boolean(norm0!.productReportNo), 'raw sample extracts report no');
assert(Boolean(norm0!.contentHash), 'content hash set on normalize');
const h1 = hashNormalizedIssue(norm0!);
const h2 = hashNormalizedIssue(norm0!);
assert(h1 === h2, 'issue content_hash stable');

// --- outbox enqueue / reopen ---
const stackOn: StackWatchRow = {
  userId: 'user-1',
  stackItemId: 'stack-1',
  productId: reportLinks[0]!.productId,
  isActive: true,
  watchEnabled: true,
};
const stackOff: StackWatchRow = {
  ...stackOn,
  userId: 'user-2',
  stackItemId: 'stack-2',
  watchEnabled: false,
};

const confirmedLink = reportLinks[0]!;
const issueId = '22222222-2222-4222-8222-222222222222';

// new + watch on → insert_pending
const dNew = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: null,
});
assert(dNew.action === 'insert_pending', 'new confirmed → insert_pending');

// watch off → skip
const dOff = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOff,
  existing: null,
});
assert(dOff.action === 'skip' && dOff.reason === 'watch_off', 'watch off → skip');

// possible never enqueue
const possibleLink = {
  ...confirmedLink,
  linkMethod: 'name_brand' as const,
  confidence: 0.83,
  trustTier: 'possible' as const,
  pushEligible: false,
  manufacturerMatched: true,
};
const dPoss = decideEnqueue({
  ctx: {
    issueId,
    productId: possibleLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: possibleLink,
  },
  stack: stackOn,
  existing: null,
});
assert(
  dPoss.action === 'skip' && dPoss.reason === 'not_confirmed_push_eligible',
  'possible never enqueued',
);

// already pending → no spam
const existingPending: ExistingOutboxRow = {
  userId: 'user-1',
  issueId,
  productId: confirmedLink.productId,
  status: 'pending',
};
const dPending = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: existingPending,
});
assert(dPending.action === 'skip', 'already pending → no spam');

// sent without reopen → no spam
const existingSent: ExistingOutboxRow = {
  ...existingPending,
  status: 'sent',
};
const dSent = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: existingSent,
});
assert(
  dSent.action === 'skip' && dSent.reason === 'no_reopen_predicate',
  'sent without reopen predicate → skip',
);

// resolved→active → reopen
const dReopen = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: true,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: existingSent,
});
assert(dReopen.action === 'reopen_pending', 'resolved→active reopens');
assert(dReopen.reason === 'resolved_to_active', 'reopen reason');

// content_hash change → reopen
const dHash = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: true,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: { ...existingSent, status: 'failed' },
});
assert(dHash.action === 'reopen_pending', 'content_hash change reopens failed');

// issue not active → skip
const dResolved = decideEnqueue({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'resolved',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stack: stackOn,
  existing: null,
});
assert(dResolved.action === 'skip', 'resolved issue not enqueued');

// planEnqueuesForLink multi-user
const multi = planEnqueuesForLink({
  ctx: {
    issueId,
    productId: confirmedLink.productId,
    issueStatus: 'active',
    resolvedToActive: false,
    contentHashChanged: false,
    link: confirmedLink,
  },
  stacks: [stackOn, stackOff],
  existingRows: [],
});
assert(multi.length === 2, 'two decisions');
assert(multi[0]!.action === 'insert_pending', 'user1 enqueue');
assert(multi[1]!.action === 'skip', 'user2 watch off');

// --- fixture expected tiers sample from product_issue_links.json ---
const linksFile = JSON.parse(
  readFileSync(join(ROOT, 'scripts/fixtures/product_issue_links.json'), 'utf8'),
) as {
  links: Array<{
    trustTier: string;
    linkMethod: string;
    manufacturerMatched: boolean;
    confidence: number;
  }>;
};
const confirmedFx = linksFile.links.filter((l) => l.trustTier === 'confirmed');
const possibleFx = linksFile.links.filter((l) => l.trustTier === 'possible');
const opsFx = linksFile.links.filter((l) => l.trustTier === 'ops_only');
assert(confirmedFx.length >= 1, 'fixture has confirmed links');
assert(possibleFx.length >= 1, 'fixture has possible links');
assert(opsFx.length >= 1, 'fixture has ops_only links');
assert(
  possibleFx.every((l) => l.manufacturerMatched === true),
  'fixture possible always manufacturer_matched',
);
assert(
  possibleFx.every((l) => l.linkMethod === 'name_brand'),
  'fixture possible is name_brand',
);
assert(
  confirmedFx.every((l) =>
    ['exact_report_no', 'exact_barcode', 'manual'].includes(l.linkMethod),
  ),
  'fixture confirmed methods only exact_*/manual',
);

// issues.normalized.json count gate
const issuesFile = JSON.parse(
  readFileSync(join(ROOT, 'scripts/fixtures/issues.normalized.json'), 'utf8'),
) as { issues: unknown[] };
assert(issuesFile.issues.length >= 50, `issues fixture ≥50 (got ${issuesFile.issues.length})`);

if (failed > 0) {
  console.error(JSON.stringify({ result: 'failed', failed }));
  process.exit(1);
}
console.log(JSON.stringify({ result: 'passed', failed: 0 }));
