/**
 * Confirmed-only outbox enqueue / reopen upsert (design § Outbox upsert & reopen).
 *
 * PR8 hard gate: **enqueue only** — no Expo send (PR9 issue-push).
 *
 * Unique (user_id, issue_id, product_id).
 * Reopen sent|suppressed|failed → pending only when:
 *   - issue resolved→active, OR
 *   - issue content_hash changed
 * Already pending|sending without reopen predicates: no-op (no spam).
 */

import type { PlannedIssueLink } from './types.ts';

export type OutboxStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'suppressed';

export interface StackWatchRow {
  userId: string;
  stackItemId: string;
  productId: string;
  isActive: boolean;
  watchEnabled: boolean;
}

export interface ExistingOutboxRow {
  userId: string;
  issueId: string;
  productId: string;
  status: OutboxStatus;
}

export interface IssueOutboxContext {
  issueId: string;
  productId: string;
  issueStatus: 'active' | 'resolved' | 'unknown';
  /** True when this sync saw status transition resolved → active. */
  resolvedToActive: boolean;
  /** True when issue content_hash changed vs prior row. */
  contentHashChanged: boolean;
  link: PlannedIssueLink;
}

export interface EnqueueDecision {
  action: 'insert_pending' | 'reopen_pending' | 'skip';
  reason: string;
  userId?: string;
  stackItemId?: string;
  issueId: string;
  productId: string;
}

export function isConfirmedPushLink(link: PlannedIssueLink): boolean {
  return link.pushEligible && link.trustTier === 'confirmed';
}

/**
 * Core gate: should this (user, issue, product) become/stay pending?
 * Does not send push.
 */
export function decideEnqueue(opts: {
  ctx: IssueOutboxContext;
  stack: StackWatchRow;
  existing: ExistingOutboxRow | null;
}): EnqueueDecision {
  const { ctx, stack, existing } = opts;
  const base = {
    issueId: ctx.issueId,
    productId: ctx.productId,
    userId: stack.userId,
    stackItemId: stack.stackItemId,
  };

  if (ctx.issueStatus !== 'active') {
    return { action: 'skip', reason: 'issue_not_active', ...base };
  }
  if (!isConfirmedPushLink(ctx.link)) {
    return { action: 'skip', reason: 'not_confirmed_push_eligible', ...base };
  }
  if (!stack.isActive) {
    return { action: 'skip', reason: 'stack_inactive', ...base };
  }
  if (!stack.watchEnabled) {
    return { action: 'skip', reason: 'watch_off', ...base };
  }
  if (stack.productId !== ctx.productId) {
    return { action: 'skip', reason: 'product_mismatch', ...base };
  }

  if (!existing) {
    return { action: 'insert_pending', reason: 'new', ...base };
  }

  if (existing.status === 'pending' || existing.status === 'sending') {
    return { action: 'skip', reason: 'already_in_flight', ...base };
  }

  // sent | suppressed | failed → reopen only on predicates
  const reopen =
    ctx.resolvedToActive || ctx.contentHashChanged;
  if (!reopen) {
    return { action: 'skip', reason: 'no_reopen_predicate', ...base };
  }

  return {
    action: 'reopen_pending',
    reason: ctx.resolvedToActive
      ? 'resolved_to_active'
      : 'content_hash_changed',
    ...base,
  };
}

/**
 * Plan all enqueue actions for one confirmed link across watch stacks.
 */
export function planEnqueuesForLink(opts: {
  ctx: IssueOutboxContext;
  stacks: StackWatchRow[];
  existingRows: ExistingOutboxRow[];
}): EnqueueDecision[] {
  if (!isConfirmedPushLink(opts.ctx.link)) {
    return opts.stacks.map((s) => ({
      action: 'skip' as const,
      reason: 'not_confirmed_push_eligible',
      userId: s.userId,
      stackItemId: s.stackItemId,
      issueId: opts.ctx.issueId,
      productId: opts.ctx.productId,
    }));
  }

  const byUser = new Map(
    opts.existingRows.map((r) => [`${r.userId}|${r.issueId}|${r.productId}`, r]),
  );

  return opts.stacks.map((stack) => {
    const key = `${stack.userId}|${opts.ctx.issueId}|${opts.ctx.productId}`;
    return decideEnqueue({
      ctx: opts.ctx,
      stack,
      existing: byUser.get(key) ?? null,
    });
  });
}

/**
 * SQL-shaped payload for service-role upsert (documentation + script reuse).
 * Matches design pseudo-SQL; WHERE reopen only applied by caller when reopening.
 */
export function outboxPendingRow(opts: {
  userId: string;
  issueId: string;
  productId: string;
  stackItemId: string | null;
  nowIso?: string;
}): Record<string, unknown> {
  return {
    user_id: opts.userId,
    issue_id: opts.issueId,
    product_id: opts.productId,
    stack_item_id: opts.stackItemId,
    status: 'pending',
    attempt_count: 0,
    next_attempt_at: opts.nowIso ?? new Date().toISOString(),
    suppress_reason: null,
    error_message: null,
    expo_ticket_id: null,
    sent_at: null,
  };
}

/** Normative reopen status set (sent | suppressed | failed). */
export const REOPENABLE_STATUSES: ReadonlySet<OutboxStatus> = new Set([
  'sent',
  'suppressed',
  'failed',
]);
