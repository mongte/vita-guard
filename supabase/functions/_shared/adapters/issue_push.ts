/**
 * Pure helpers for issue-push (PR9).
 * No network — unit-testable backoff, suppress, Expo payload shape.
 *
 * Design: claim → sending lease → Expo ≤100 batch → sent|failed|suppressed.
 * Suppress: not Confirmed path (enqueue-time), watch off, issue resolved,
 * device_not_registered, max_attempts, expired_7d / no_device.
 */

export type OutboxSendStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'suppressed';

export interface ClaimedNotification {
  id: string;
  userId: string;
  issueId: string;
  productId: string;
  stackItemId: string | null;
  attemptCount: number;
  createdAt: string;
}

export type SuppressReason =
  | 'watch_off'
  | 'stack_inactive'
  | 'issue_resolved'
  | 'issue_not_active'
  | 'no_device'
  | 'device_not_registered'
  | 'max_attempts'
  | 'expired_7d'
  | 'ff_push_trust_off';

export type SendDecision =
  | { action: 'send'; tokens: string[] }
  | { action: 'suppress'; reason: SuppressReason }
  | {
      action: 'defer';
      reason: 'no_device' | 'ff_push_trust_off';
      nextAttemptAtIso: string;
    }
  | { action: 'skip'; reason: string };

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  priority: 'high';
  channelId: string;
  sound: 'default';
  data: { url: string };
  /**
   * iOS interruption: active (default high-priority remote).
   * Do not use critical without entitlement (MVP).
   */
  interruptionLevel?: 'active' | 'timeSensitive' | 'passive' | 'critical';
}

export const TRUST_PUSH_CHANNEL_ID = 'trust-alerts';
export const TRUST_PUSH_TITLE = '제품 관련 공표 안내';
export const MAX_SEND_ATTEMPTS = 5;
export const EXPO_BATCH_SIZE = 100;
export const LEASE_MINUTES = 5;

/** Backoff: 2m * 2^least(attempt_count, 6) — cap ~2h (design). */
export function backoffMs(attemptCount: number): number {
  const exp = Math.min(Math.max(attemptCount, 0), 6);
  const minutes = 2 * 2 ** exp;
  const capped = Math.min(minutes, 120);
  return capped * 60_000;
}

export function nextAttemptAt(attemptCount: number, now = new Date()): Date {
  return new Date(now.getTime() + backoffMs(attemptCount));
}

/** Deep link URL for Trust push data (design scheme). */
export function trustDeepLinkUrl(productId: string, issueId: string): string {
  return `vitaguard://products/${productId}/issues/${issueId}`;
}

export function trustPushBody(productName: string): string {
  const name = productName.trim() || '제품';
  return `스택의 ${name}에 확인된 이슈가 있습니다. 공식 안내를 확인하세요.`;
}

export function buildExpoPushMessages(opts: {
  tokens: string[];
  productId: string;
  issueId: string;
  productName: string;
}): ExpoPushMessage[] {
  const body = trustPushBody(opts.productName);
  const url = trustDeepLinkUrl(opts.productId, opts.issueId);
  return opts.tokens.map((to) => ({
    to,
    title: TRUST_PUSH_TITLE,
    body,
    priority: 'high' as const,
    channelId: TRUST_PUSH_CHANNEL_ID,
    sound: 'default' as const,
    interruptionLevel: 'active' as const,
    data: { url },
  }));
}

/**
 * Pre-send suppress / defer gates (Confirmed was enforced at enqueue).
 */
export function decideSend(opts: {
  issueStatus: 'active' | 'resolved' | 'unknown' | string;
  stackActive: boolean | null;
  watchEnabled: boolean | null;
  /** Active Expo tokens for the user */
  tokens: string[];
  /** When no device, defer until this (ISO) unless past 7d window */
  createdAt: string;
  now?: Date;
  ffPushTrust?: boolean;
}): SendDecision {
  const now = opts.now ?? new Date();

  // Do not permanently suppress when flag is off — defer so enable later still delivers.
  if (opts.ffPushTrust === false) {
    const next = new Date(now.getTime() + 60 * 60_000).toISOString();
    return { action: 'defer', reason: 'ff_push_trust_off', nextAttemptAtIso: next };
  }

  if (opts.issueStatus !== 'active') {
    return {
      action: 'suppress',
      reason: opts.issueStatus === 'resolved' ? 'issue_resolved' : 'issue_not_active',
    };
  }

  // stack missing / inactive / watch off
  if (opts.stackActive === false) {
    return { action: 'suppress', reason: 'stack_inactive' };
  }
  if (opts.watchEnabled === false) {
    return { action: 'suppress', reason: 'watch_off' };
  }

  if (opts.tokens.length === 0) {
    const created = new Date(opts.createdAt).getTime();
    const ageMs = now.getTime() - created;
    if (Number.isFinite(created) && ageMs >= 7 * 24 * 60 * 60 * 1000) {
      return { action: 'suppress', reason: 'no_device' };
    }
    // Defer without burning max attempts as hard suppress
    const next = new Date(now.getTime() + 30 * 60_000).toISOString();
    return { action: 'defer', reason: 'no_device', nextAttemptAtIso: next };
  }

  return { action: 'send', tokens: opts.tokens };
}

export type ExpoTicketResult =
  | { ok: true; ticketId: string }
  | { ok: false; kind: 'DeviceNotRegistered'; message: string }
  | { ok: false; kind: 'transient'; message: string };

/**
 * Normalize one Expo push ticket (design outcomes).
 */
export function interpretExpoTicket(ticket: unknown): ExpoTicketResult {
  if (!ticket || typeof ticket !== 'object') {
    return { ok: false, kind: 'transient', message: 'empty_ticket' };
  }
  const t = ticket as Record<string, unknown>;
  if (t.status === 'ok') {
    const id = typeof t.id === 'string' ? t.id : '';
    return { ok: true, ticketId: id };
  }
  const details = (t.details ?? {}) as Record<string, unknown>;
  const err =
    (typeof t.message === 'string' ? t.message : '') ||
    (typeof details.error === 'string' ? details.error : '') ||
    'expo_error';
  const code =
    (typeof details.error === 'string' ? details.error : '') ||
    (typeof t.message === 'string' ? t.message : '');
  if (
    code === 'DeviceNotRegistered' ||
    /DeviceNotRegistered/i.test(err) ||
    /not a registered push/i.test(err)
  ) {
    return { ok: false, kind: 'DeviceNotRegistered', message: err };
  }
  return { ok: false, kind: 'transient', message: err };
}

/**
 * Aggregate multi-token tickets into one outbox write outcome.
 * - Any ok ticket → sent (partial success OK for multi-device)
 * - All DeviceNotRegistered → suppressed device_not_registered
 * - Else transient → failed + backoff
 */
export function aggregateTicketOutcomes(
  results: ExpoTicketResult[],
): {
  outcome: 'sent' | 'suppressed' | 'failed';
  expoTicketId: string | null;
  errorMessage: string | null;
  suppressReason: SuppressReason | null;
  deactivateTokens: boolean;
} {
  if (results.length === 0) {
    return {
      outcome: 'failed',
      expoTicketId: null,
      errorMessage: 'no_tickets',
      suppressReason: null,
      deactivateTokens: false,
    };
  }
  const ok = results.find((r) => r.ok);
  if (ok && ok.ok) {
    return {
      outcome: 'sent',
      expoTicketId: ok.ticketId || null,
      errorMessage: null,
      suppressReason: null,
      deactivateTokens: false,
    };
  }
  const allDnr = results.every((r) => !r.ok && r.kind === 'DeviceNotRegistered');
  if (allDnr) {
    return {
      outcome: 'suppressed',
      expoTicketId: null,
      errorMessage: results.map((r) => (!r.ok ? r.message : '')).join('; '),
      suppressReason: 'device_not_registered',
      deactivateTokens: true,
    };
  }
  return {
    outcome: 'failed',
    expoTicketId: null,
    errorMessage: results
      .map((r) => (r.ok ? '' : r.message))
      .filter(Boolean)
      .join('; '),
    suppressReason: null,
    deactivateTokens: results.some(
      (r) => !r.ok && r.kind === 'DeviceNotRegistered',
    ),
  };
}

/**
 * After a failed send attempt, compute next status fields.
 * attempt_count is the value AFTER increment.
 */
export function failedAttemptPatch(
  previousAttemptCount: number,
  errorMessage: string,
  now = new Date(),
): {
  status: 'failed' | 'suppressed';
  attempt_count: number;
  next_attempt_at: string;
  error_message: string;
  suppress_reason: SuppressReason | null;
} {
  const attempt_count = previousAttemptCount + 1;
  if (attempt_count >= MAX_SEND_ATTEMPTS) {
    return {
      status: 'suppressed',
      attempt_count,
      next_attempt_at: now.toISOString(),
      error_message: errorMessage,
      suppress_reason: 'max_attempts',
    };
  }
  return {
    status: 'failed',
    attempt_count,
    next_attempt_at: nextAttemptAt(attempt_count, now).toISOString(),
    error_message: errorMessage,
    suppress_reason: null,
  };
}

/** Chunk array into batches of size n (Expo ≤100). */
export function chunk<T>(arr: T[], size: number): T[][] {
  const n = Math.max(1, size);
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) {
    out.push(arr.slice(i, i + n));
  }
  return out;
}
