#!/usr/bin/env npx tsx
/**
 * Offline unit checks for adapters, content_hash stability, merge policy.
 * No network. Exit 0 on pass.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hashNormalizedProduct,
} from '../supabase/functions/_shared/adapters/content_hash.ts';
import {
  applyMergeInMemory,
  emptyIndexes,
  planMerge,
} from '../supabase/functions/_shared/adapters/merge.ts';
import {
  normalizeMfdsCatalogRecord,
} from '../supabase/functions/_shared/adapters/mfds_catalog.ts';
import {
  normalizeBarcodeMapRecord,
} from '../supabase/functions/_shared/adapters/barcode_map.ts';
import type {
  NormalizedProduct,
  RawRecord,
} from '../supabase/functions/_shared/adapters/types.ts';
import { normalizeBarcode } from '../supabase/functions/_shared/barcodes.ts';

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

// --- barcodes ---
assert(normalizeBarcode('880-1234-567001') === '8801234567001', 'normalizeBarcode strips non-digits');
assert(normalizeBarcode('') === undefined, 'normalizeBarcode empty → undefined');
assert(normalizeBarcode(null) === undefined, 'normalizeBarcode null → undefined');

// --- content_hash stability ---
const sample: NormalizedProduct = {
  externalKey: 'test:1',
  name: '칼슘 프리미엄 츄어블',
  brandName: '본사브랜드A',
  manufacturerName: '테스트헬스케어',
  barcode: '8801234567001',
  reportNo: '20140010001',
  dailyDoseText: '1일 2회, 1회 2정',
  howToTakeText: '씹어서 섭취',
  timingText: '식후',
  minIntervalHours: 8,
  form: 'chewable',
  claims: [
    { claimText: '뼈와 치아 형성에 필요', sourceSystem: 'mfds_catalog' },
  ],
  ingredients: [
    {
      name: '칼슘',
      amountValue: 200,
      amountUnit: 'mg',
      amountText: '200mg',
      isPrimary: true,
    },
  ],
  raw: {},
  contentHash: '',
};
const h1 = hashNormalizedProduct(sample);
const h2 = hashNormalizedProduct({
  ...sample,
  claims: [...sample.claims].reverse(),
  ingredients: [...sample.ingredients],
});
assert(h1 === h2, 'content_hash stable across claim order');
assert(/^[0-9a-f]{64}$/.test(h1), 'content_hash is sha256 hex');
sample.contentHash = h1;

// --- normalize fixture product ---
const productsFile = JSON.parse(
  readFileSync(join(ROOT, 'scripts/fixtures/products.normalized.json'), 'utf8'),
) as { products: Array<Record<string, unknown>> };

assert(productsFile.products.length >= 10, `fixtures have ≥10 products (got ${productsFile.products.length})`);
assert(productsFile.products.length >= 100, `fixtures have 100 products (got ${productsFile.products.length})`);

const raw: RawRecord = {
  source: 'mfds_catalog',
  sourceRecordId: String(productsFile.products[0]!.externalKey),
  payload: productsFile.products[0]!,
  fetchedAt: '2026-08-03T00:00:00.000Z',
};
const norm = normalizeMfdsCatalogRecord(raw);
assert(norm != null, 'normalize first fixture product');
assert(norm!.name.includes('칼슘'), 'normalized name');
assert((norm!.claims?.length ?? 0) >= 1, 'normalized claims non-empty');
assert((norm!.ingredients?.length ?? 0) >= 1, 'normalized ingredients non-empty');

// --- merge: mfds then barcode_map retains claims ---
const indexes = emptyIndexes();
const mfdsProduct = normalizeMfdsCatalogRecord({
  source: 'mfds_catalog',
  sourceRecordId: '20200018888',
  payload: productsFile.products.find(
    (p) => p.fixtureTag === 'claims_authority_mfds' || p.barcode === '8807777123456',
  )!,
  fetchedAt: '2026-08-03T00:00:00.000Z',
})!;

const d1 = planMerge(mfdsProduct, 'mfds_catalog', indexes);
assert(d1.wipeClaims === true, 'mfds_catalog wipeClaims=true');
assert(d1.action === 'create', 'mfds create');
const id = applyMergeInMemory(d1, mfdsProduct, 'mfds_catalog', indexes, () => 'fixed-id-1');
assert(indexes.products.get(id)!.claimCount >= 1, 'claims after mfds');

const bc = normalizeBarcodeMapRecord({
  source: 'barcode_map',
  sourceRecordId: 'bcmap:8807777123456',
  payload: {
    BAR_CD: '8807777123456',
    PRDLST_NM: '비타민D 2000IU',
    claimText: 'SPOILER_MUST_NOT_WIPE',
    SOURCE_RECORD_ID: 'bcmap:8807777123456',
  },
  fetchedAt: '2026-08-03T00:00:00.000Z',
})!;

const d2 = planMerge(bc, 'barcode_map', indexes);
assert(d2.wipeClaims === false, 'barcode_map never wipeClaims');
assert(d2.fillEmptyClaims === false, 'barcode_map fillEmptyClaims=false when claims exist');
assert(d2.claims.length === 0, 'barcode_map does not replace claims');
assert(d2.productId === id, 'barcode_map merges into same product via barcode');
applyMergeInMemory(d2, bc, 'barcode_map', indexes, () => 'should-not-create');
assert(indexes.products.size === 1, 'still one product after barcode_map');
assert(indexes.products.get(id)!.claimCount >= 1, 'MFDS claims retained after barcode_map');
assert(
  indexes.bySourceLink.has('barcode_map|bcmap:8807777123456'),
  'barcode_map source link attached',
);

// --- fill-empty path ---
const indexes2 = emptyIndexes();
const bare = normalizeBarcodeMapRecord({
  source: 'barcode_map',
  sourceRecordId: 'bcmap:999',
  payload: {
    BAR_CD: '8809999999999',
    PRDLST_NM: 'Only Barcode Product',
    claimText: 'secondary claim only',
  },
  fetchedAt: '2026-08-03T00:00:00.000Z',
})!;
const d3 = planMerge(bare, 'barcode_map', indexes2);
assert(d3.wipeClaims === false, 'new barcode_map product wipeClaims=false');
assert(d3.fillEmptyClaims === true, 'fillEmptyClaims when zero claims');
assert(d3.claims.length === 1, 'insert secondary claims when empty');
assert(d3.action === 'create', 'fill-empty barcode_map alone is create');
// Write-path contract: fillEmptyClaims + claimsToWrite must be insertable (no DELETE).
assert(
  d3.fillEmptyClaims && d3.claims.length > 0 && !d3.wipeClaims,
  'write path would INSERT fill-empty claims without DELETE',
);

// --- Issue 1: isActive/isSearchable source priority (barcode_map must not resurrect) ---
const indexes3 = emptyIndexes();
const inactiveMfds: NormalizedProduct = {
  ...mfdsProduct,
  isActive: false,
  isSearchable: false,
  dataCompleteness: 40,
  contentHash: hashNormalizedProduct(mfdsProduct),
};
const dInactive = planMerge(inactiveMfds, 'mfds_catalog', indexes3);
assert(dInactive.action === 'create', 'inactive mfds create');
const idInactive = applyMergeInMemory(
  dInactive,
  inactiveMfds,
  'mfds_catalog',
  indexes3,
  () => 'inactive-id',
);
assert(indexes3.products.get(idInactive)!.scalars.isActive === false, 'mfds isActive=false stored');
assert(
  indexes3.products.get(idInactive)!.scalars.isSearchable === false,
  'mfds isSearchable=false stored',
);

const bcTouch = normalizeBarcodeMapRecord({
  source: 'barcode_map',
  sourceRecordId: 'bcmap:8807777123456',
  payload: {
    BAR_CD: mfdsProduct.barcode,
    PRDLST_NM: 'SPOILER NAME MUST NOT WIN',
    claimText: 'SPOILER_CLAIM',
    SOURCE_RECORD_ID: 'bcmap:8807777123456',
  },
  fetchedAt: '2026-08-03T00:00:00.000Z',
})!;
// barcode_map adapter always emits isActive/isSearchable true
assert(bcTouch.isActive === true, 'barcode_map payload defaults isActive true');
const dTouch = planMerge(bcTouch, 'barcode_map', indexes3);
applyMergeInMemory(dTouch, bcTouch, 'barcode_map', indexes3, () => 'x');
const afterTouch = indexes3.products.get(idInactive)!;
assert(afterTouch.scalars.isActive === false, 'barcode_map does not resurrect isActive');
assert(
  afterTouch.scalars.isSearchable === false,
  'barcode_map does not resurrect isSearchable',
);
assert(afterTouch.claimCount >= 1, 'claims retained while inactive');
assert(dTouch.wipeClaims === false, 'inactive path still no wipeClaims');
assert(
  afterTouch.scalars.name === inactiveMfds.name,
  'barcode_map does not overwrite higher-priority name',
);

// --- Issue 4: authoritative re-ingest identical hash → noop (no wipe rewrite) ---
const indexes4 = emptyIndexes();
const dCreate = planMerge(mfdsProduct, 'mfds_catalog', indexes4);
const id4 = applyMergeInMemory(dCreate, mfdsProduct, 'mfds_catalog', indexes4, () => 'id4');
const dAgain = planMerge(mfdsProduct, 'mfds_catalog', indexes4);
assert(dAgain.action === 'noop', 'identical content_hash authoritative re-ingest is noop');
assert(dAgain.wipeClaims === false, 'noop suppresses wipeClaims write');
assert(dAgain.claims.length === 0, 'noop emits no claim writes');
assert(dAgain.productId === id4, 'noop still resolves same product for source link');

if (failed > 0) {
  console.error(JSON.stringify({ result: 'failed', failed }));
  process.exit(1);
}
console.log(JSON.stringify({ result: 'passed', failed: 0 }));
