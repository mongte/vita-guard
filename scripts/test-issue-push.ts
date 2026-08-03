#!/usr/bin/env npx tsx
/**
 * Offline unit gates for issue-push pure logic (PR9).
 * No network. Exit 0 on pass.
 *
 * Gates:
 * - backoff formula
 * - suppress watch_off / issue_resolved / not active
 * - no Confirmed push path for watch off
 * - no_device defer vs 7d suppress
 * - Expo payload deep link + channel
 * - DeviceNotRegistered vs transient aggregation
 * - max_attempts → suppressed
 * - chunk size 100
 */

import {
  aggregateTicketOutcomes,
  backoffMs,
  buildExpoPushMessages,
  chunk,
  decideSend,
  failedAttemptPatch,
  interpretExpoTicket,
  MAX_SEND_ATTEMPTS,
  nextAttemptAt,
  trustDeepLinkUrl,
  TRUST_PUSH_CHANNEL_ID,
  TRUST_PUSH_TITLE,
} from '../supabase/functions/_shared/adapters/issue_push.ts';

let failed = 0;

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- backoff ---
assert(backoffMs(0) === 2 * 60_000, 'backoff attempt 0 = 2m');
assert(backoffMs(1) === 4 * 60_000, 'backoff attempt 1 = 4m');
assert(backoffMs(6) === 120 * 60_000, 'backoff attempt 6 = 2h cap via 2*2^6=128 → cap 120');
assert(backoffMs(10) === 120 * 60_000, 'backoff high attempt still capped 2h');
const na = nextAttemptAt(1, new Date('2026-01-01T00:00:00.000Z'));
assert(
  na.toISOString() === '2026-01-01T00:04:00.000Z',
  'nextAttemptAt attempt 1 = +4m',
);

// --- decideSend suppress rules ---
const base = {
  issueStatus: 'active' as const,
  stackActive: true,
  watchEnabled: true,
  tokens: ['ExponentPushToken[abc]'],
  createdAt: new Date().toISOString(),
  ffPushTrust: true,
};

assert(
  decideSend({ ...base, watchEnabled: false }).action === 'suppress' &&
    (decideSend({ ...base, watchEnabled: false }) as { reason: string }).reason ===
      'watch_off',
  'watch off → suppress watch_off',
);
assert(
  decideSend({ ...base, stackActive: false }).action === 'suppress',
  'stack inactive → suppress',
);
assert(
  decideSend({ ...base, issueStatus: 'resolved' }).action === 'suppress' &&
    (decideSend({ ...base, issueStatus: 'resolved' }) as { reason: string })
      .reason === 'issue_resolved',
  'issue resolved → suppress',
);
assert(
  decideSend({ ...base, ffPushTrust: false }).action === 'defer',
  'ff_push_trust off → defer (do not burn outbox)',
);
assert(decideSend(base).action === 'send', 'happy path → send');

// no device: defer if young
const defer = decideSend({
  ...base,
  tokens: [],
  createdAt: new Date().toISOString(),
});
assert(defer.action === 'defer', 'no device young → defer');

// no device: suppress if ≥7d
const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
const expired = decideSend({ ...base, tokens: [], createdAt: old });
assert(
  expired.action === 'suppress' &&
    (expired as { reason: string }).reason === 'no_device',
  'no device ≥7d → suppress no_device',
);

// --- payload ---
const msgs = buildExpoPushMessages({
  tokens: ['ExponentPushToken[a]', 'ExponentPushToken[b]'],
  productId: '11111111-1111-1111-1111-111111111111',
  issueId: '22222222-2222-2222-2222-222222222222',
  productName: '테스트 칼슘',
});
assert(msgs.length === 2, 'one message per token');
assert(msgs[0]!.title === TRUST_PUSH_TITLE, 'Korean title');
assert(msgs[0]!.channelId === TRUST_PUSH_CHANNEL_ID, 'trust-alerts channel');
assert(msgs[0]!.priority === 'high', 'high priority');
assert(msgs[0]!.interruptionLevel === 'active', 'iOS interruption active');
assert(
  msgs[0]!.data.url ===
    trustDeepLinkUrl(
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
    ),
  'deep link products/.../issues/...',
);
assert(
  msgs[0]!.body.includes('테스트 칼슘'),
  'body includes product name',
);

// --- tickets ---
assert(
  interpretExpoTicket({ status: 'ok', id: 'ticket-1' }).ok === true,
  'ticket ok',
);
const dnr = interpretExpoTicket({
  status: 'error',
  message: 'device gone',
  details: { error: 'DeviceNotRegistered' },
});
assert(!dnr.ok && dnr.kind === 'DeviceNotRegistered', 'DeviceNotRegistered');
const transient = interpretExpoTicket({
  status: 'error',
  message: 'rate limited',
  details: { error: 'MessageRateExceeded' },
});
assert(!transient.ok && transient.kind === 'transient', 'transient error');

const aggOk = aggregateTicketOutcomes([
  { ok: true, ticketId: 't1' },
  { ok: false, kind: 'DeviceNotRegistered', message: 'x' },
]);
assert(aggOk.outcome === 'sent', 'partial multi-device success → sent');

const aggDnr = aggregateTicketOutcomes([
  { ok: false, kind: 'DeviceNotRegistered', message: 'x' },
  { ok: false, kind: 'DeviceNotRegistered', message: 'y' },
]);
assert(
  aggDnr.outcome === 'suppressed' && aggDnr.deactivateTokens,
  'all DNR → suppress + deactivate',
);

const aggFail = aggregateTicketOutcomes([
  { ok: false, kind: 'transient', message: 'boom' },
]);
assert(aggFail.outcome === 'failed', 'transient → failed');

// --- max attempts ---
const fail4 = failedAttemptPatch(3, 'err', new Date('2026-01-01T00:00:00.000Z'));
assert(fail4.status === 'failed' && fail4.attempt_count === 4, 'attempt 4 still failed');
const fail5 = failedAttemptPatch(4, 'err');
assert(
  fail5.status === 'suppressed' &&
    fail5.suppress_reason === 'max_attempts' &&
    fail5.attempt_count === MAX_SEND_ATTEMPTS,
  'attempt 5 → suppressed max_attempts',
);

// --- chunk ---
const parts = chunk(Array.from({ length: 250 }, (_, i) => i), 100);
assert(parts.length === 3 && parts[0]!.length === 100 && parts[2]!.length === 50, 'chunk 100');

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll issue-push unit gates passed.');
