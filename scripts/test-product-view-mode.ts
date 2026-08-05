#!/usr/bin/env npx tsx
/**
 * Golden tests for product detail view-mode resolution (PR-V1 / KD-V23).
 * No network. Exit 0 on pass.
 *
 * Covers: array params, issueId → detail, invalid view fallback,
 * explicit view overrides issueId, no issue → summary.
 */

import {
  normalizeQueryParam,
  parseFromParam,
  parseViewParam,
  resolveInitialView,
} from '../apps/mobile/src/features/product-detail/resolve-view-mode.ts';

let failed = 0;

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual !== expected) {
    console.error(`FAIL: ${msg}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- normalizeQueryParam ---
assertEq(normalizeQueryParam(undefined), undefined, 'normalize undefined');
assertEq(normalizeQueryParam(null), undefined, 'normalize null');
assertEq(normalizeQueryParam(''), undefined, 'normalize empty string');
assertEq(normalizeQueryParam('  '), undefined, 'normalize whitespace-only');
assertEq(normalizeQueryParam('detail'), 'detail', 'normalize string');
assertEq(normalizeQueryParam(['summary', 'detail']), 'summary', 'normalize array → first');
assertEq(normalizeQueryParam(['  detail  ']), 'detail', 'normalize array trims');
assertEq(normalizeQueryParam([]), undefined, 'normalize empty array');

// --- resolveInitialView: defaults ---
assertEq(
  resolveInitialView({}),
  'summary',
  'no params → summary',
);
assertEq(
  resolveInitialView({ viewParam: null, issueId: null }),
  'summary',
  'null params → summary',
);
assertEq(
  resolveInitialView({ viewParam: undefined, issueId: undefined }),
  'summary',
  'undefined params → summary',
);

// --- issueId → detail ---
assertEq(
  resolveInitialView({ issueId: 'iss-1' }),
  'detail',
  'issueId present → detail',
);
assertEq(
  resolveInitialView({ issueId: ['iss-arr'] }),
  'detail',
  'issueId array → detail',
);
assertEq(
  resolveInitialView({ issueId: '  ' }),
  'summary',
  'whitespace issueId ignored → summary',
);

// --- explicit view wins ---
assertEq(
  resolveInitialView({ viewParam: 'summary' }),
  'summary',
  'explicit view=summary',
);
assertEq(
  resolveInitialView({ viewParam: 'detail' }),
  'detail',
  'explicit view=detail',
);
assertEq(
  resolveInitialView({ viewParam: 'summary', issueId: 'iss-1' }),
  'summary',
  'explicit view=summary overrides issueId',
);
assertEq(
  resolveInitialView({ viewParam: 'detail', issueId: 'iss-1' }),
  'detail',
  'explicit view=detail with issueId still detail',
);
assertEq(
  resolveInitialView({ viewParam: ['summary'], issueId: ['iss-1'] }),
  'summary',
  'array view=summary overrides array issueId',
);
assertEq(
  resolveInitialView({ viewParam: ['detail'], issueId: undefined }),
  'detail',
  'array view=detail',
);

// --- invalid view fallback ---
assertEq(
  resolveInitialView({ viewParam: 'full' }),
  'summary',
  'invalid view without issue → summary',
);
assertEq(
  resolveInitialView({ viewParam: 'FULL', issueId: 'x' }),
  'detail',
  'invalid view + issueId → detail (fallback to issue rule)',
);
// Case-sensitive: " Summary " → "Summary" (invalid after trim)
assertEq(
  resolveInitialView({ viewParam: ' Summary ', issueId: 'x' }),
  'detail',
  'mixed-case Summary invalid + issueId → detail',
);
assertEq(
  resolveInitialView({ viewParam: ' Summary ' }),
  'summary',
  'mixed-case Summary invalid alone → summary',
);
assertEq(
  resolveInitialView({ viewParam: ' summary ' }),
  'summary',
  'lowercase summary with spaces → summary',
);
assertEq(
  resolveInitialView({ viewParam: ' detail ', issueId: 'x' }),
  'detail',
  'lowercase detail with spaces wins over issueId',
);
assertEq(
  resolveInitialView({ viewParam: ['bogus', 'detail'] }),
  'summary',
  'array uses first only — bogus first → invalid → summary',
);

// --- parseViewParam ---
assertEq(parseViewParam('summary'), 'summary', 'parseViewParam summary');
assertEq(parseViewParam('detail'), 'detail', 'parseViewParam detail');
assertEq(parseViewParam('nope'), null, 'parseViewParam invalid → null');
assertEq(parseViewParam(['detail']), 'detail', 'parseViewParam array');
assertEq(parseViewParam(null), null, 'parseViewParam null');

// --- parseFromParam ---
assertEq(parseFromParam('scan'), 'scan', 'parseFromParam scan');
assertEq(parseFromParam('search'), 'search', 'parseFromParam search');
assertEq(parseFromParam('push'), 'push', 'parseFromParam push');
assertEq(parseFromParam('link'), 'link', 'parseFromParam link');
assertEq(parseFromParam('other'), 'unknown', 'parseFromParam unknown fallback');
assertEq(parseFromParam(undefined), 'unknown', 'parseFromParam undefined');
assertEq(parseFromParam(['scan', 'search']), 'scan', 'parseFromParam array first');

// --- summary ---
if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll product view-mode tests passed.');
