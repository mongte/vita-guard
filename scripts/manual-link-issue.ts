#!/usr/bin/env npx tsx
/**
 * scripts/manual-link-issue.ts
 *
 * Ops path for `manual` product_issue_links (confidence 1.0, confirmed, push-eligible).
 * Service role only. Does **not** send Expo push — only optional outbox enqueue.
 *
 * Usage:
 *   npx tsx scripts/manual-link-issue.ts --issue-id <uuid> --product-id <uuid>
 *   npx tsx scripts/manual-link-issue.ts --issue-id <uuid> --product-id <uuid> --enqueue-push
 *   npx tsx scripts/manual-link-issue.ts --issue-id <uuid> --product-id <uuid> --dry-run
 *
 * Env:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * See docs/ops/manual-issue-link.md for dual-control checklist.
 */

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { planManualLink } from '../supabase/functions/_shared/adapters/issue_link.ts';
import {
  outboxPendingRow,
  planEnqueuesForLink,
  type OutboxStatus,
  type StackWatchRow,
} from '../supabase/functions/_shared/adapters/issue_outbox.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
void __dirname;

interface CliOptions {
  issueId: string | null;
  productId: string | null;
  enqueuePush: boolean;
  dryRun: boolean;
  note: string | null;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    issueId: null,
    productId: null,
    enqueuePush: false,
    dryRun: false,
    note: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--issue-id') opts.issueId = argv[++i] ?? null;
    else if (a === '--product-id') opts.productId = argv[++i] ?? null;
    else if (a === '--enqueue-push') opts.enqueuePush = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--note') opts.note = argv[++i] ?? null;
    else if (a === '--help' || a === '-h') {
      printHelp();
      process.exit(0);
    }
  }
  return opts;
}

function printHelp(): void {
  console.log(`manual-link-issue.ts — ops manual product↔issue link (KD23)

Required:
  --issue-id UUID
  --product-id UUID

Options:
  --enqueue-push   Enqueue issue_notifications for active watch stacks (Confirmed)
  --dry-run        Plan only; no DB writes
  --note TEXT      Audit note stored in ingest_runs.meta

Env (non-dry-run):
  SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY

Hard gate: never sends Expo push (PR9).
`);
}

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v,
  );
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.issueId || !opts.productId) {
    printHelp();
    process.exit(2);
  }
  if (!isUuid(opts.issueId) || !isUuid(opts.productId)) {
    console.error(JSON.stringify({ error: 'invalid_uuid' }));
    process.exit(2);
  }

  const link = planManualLink({
    productId: opts.productId,
    issueId: opts.issueId,
  });

  console.log(
    JSON.stringify({
      job: 'manual-link-issue',
      dryRun: opts.dryRun,
      enqueuePush: opts.enqueuePush,
      plannedLink: link,
      pushSend: false,
    }),
  );

  if (opts.dryRun) {
    console.log(
      JSON.stringify({
        result: 'ok',
        dryRun: true,
        wouldWrite: {
          product_issue_links: {
            product_id: opts.productId,
            issue_id: opts.issueId,
            link_method: 'manual',
            confidence: 1.0,
            manufacturer_matched: true,
          },
          issue_notifications: opts.enqueuePush
            ? 'enqueue for active+watch stacks (Confirmed only)'
            : 'skipped (pass --enqueue-push)',
        },
      }),
    );
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required (or use --dry-run)',
    );
  }

  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Validate issue + product exist
  const { data: issue, error: issueErr } = await sb
    .from('issues')
    .select('id, status, external_key, title')
    .eq('id', opts.issueId)
    .maybeSingle();
  if (issueErr) throw issueErr;
  if (!issue) {
    console.error(JSON.stringify({ error: 'issue_not_found', id: opts.issueId }));
    process.exit(1);
  }

  const { data: product, error: productErr } = await sb
    .from('products')
    .select('id, name')
    .eq('id', opts.productId)
    .maybeSingle();
  if (productErr) throw productErr;
  if (!product) {
    console.error(
      JSON.stringify({ error: 'product_not_found', id: opts.productId }),
    );
    process.exit(1);
  }

  const { data: run, error: runErr } = await sb
    .from('ingest_runs')
    .insert({
      job_name: 'manual-link-issue',
      source_system: 'manual',
      status: 'running',
      meta: {
        issueId: opts.issueId,
        productId: opts.productId,
        enqueuePush: opts.enqueuePush,
        note: opts.note,
        operator: process.env.USER ?? process.env.USERNAME ?? null,
      },
    })
    .select('id')
    .single();
  if (runErr) throw runErr;

  const { error: linkErr } = await sb.from('product_issue_links').upsert(
    {
      product_id: opts.productId,
      issue_id: opts.issueId,
      link_method: 'manual',
      confidence: 1.0,
      manufacturer_matched: true,
    },
    { onConflict: 'product_id,issue_id' },
  );
  if (linkErr) {
    await sb
      .from('ingest_runs')
      .update({
        status: 'failed',
        finished_at: new Date().toISOString(),
        error_message: linkErr.message,
      })
      .eq('id', run.id);
    throw linkErr;
  }

  let enqueued = 0;
  let enqueueSkipped = 0;

  if (opts.enqueuePush) {
    if (issue.status !== 'active') {
      console.log(
        JSON.stringify({
          warn: 'issue_not_active',
          status: issue.status,
          note: 'link written; enqueue skipped (issue not active)',
        }),
      );
      enqueueSkipped++;
    } else {
      const { data: stacks, error: stackErr } = await sb
        .from('user_stack_items')
        .select('id, user_id, product_id, is_active, watch_enabled')
        .eq('product_id', opts.productId)
        .eq('is_active', true)
        .eq('watch_enabled', true);
      if (stackErr) throw stackErr;

      const stackRows: StackWatchRow[] = (stacks ?? []).map((s) => ({
        userId: s.user_id as string,
        stackItemId: s.id as string,
        productId: s.product_id as string,
        isActive: Boolean(s.is_active),
        watchEnabled: Boolean(s.watch_enabled),
      }));

      const userIds = stackRows.map((s) => s.userId);
      let existing: Array<{
        user_id: string;
        issue_id: string;
        product_id: string;
        status: string;
      }> = [];
      if (userIds.length > 0) {
        const { data, error } = await sb
          .from('issue_notifications')
          .select('user_id, issue_id, product_id, status')
          .eq('issue_id', opts.issueId)
          .eq('product_id', opts.productId)
          .in('user_id', userIds);
        if (error) throw error;
        existing = data ?? [];
      }

      const decisions = planEnqueuesForLink({
        ctx: {
          issueId: opts.issueId,
          productId: opts.productId,
          issueStatus: issue.status as 'active' | 'resolved' | 'unknown',
          // Manual ops force reopen-eligible by treating as content change when re-linking
          resolvedToActive: false,
          contentHashChanged: true,
          link,
        },
        stacks: stackRows,
        existingRows: existing.map((r) => ({
          userId: r.user_id,
          issueId: r.issue_id,
          productId: r.product_id,
          status: r.status as OutboxStatus,
        })),
      });

      for (const d of decisions) {
        if (d.action === 'skip') {
          enqueueSkipped++;
          continue;
        }
        if (d.action === 'insert_pending') {
          const row = outboxPendingRow({
            userId: d.userId!,
            issueId: d.issueId,
            productId: d.productId,
            stackItemId: d.stackItemId ?? null,
          });
          const { error } = await sb
            .from('issue_notifications')
            .upsert(row, { onConflict: 'user_id,issue_id,product_id' });
          if (error) {
            enqueueSkipped++;
            continue;
          }
          enqueued++;
          continue;
        }
        // reopen
        const { data: updated, error: upErr } = await sb
          .from('issue_notifications')
          .update({
            status: 'pending',
            attempt_count: 0,
            next_attempt_at: new Date().toISOString(),
            suppress_reason: null,
            error_message: null,
            expo_ticket_id: null,
            sent_at: null,
            stack_item_id: d.stackItemId ?? null,
          })
          .eq('user_id', d.userId!)
          .eq('issue_id', d.issueId)
          .eq('product_id', d.productId)
          .in('status', ['sent', 'suppressed', 'failed'])
          .select('id');
        if (upErr) throw upErr;
        if (updated && updated.length > 0) enqueued++;
        else enqueueSkipped++;
      }
    }
  }

  await sb
    .from('ingest_runs')
    .update({
      status: 'succeeded',
      finished_at: new Date().toISOString(),
      stats: {
        linked: 1,
        enqueued,
        enqueueSkipped,
        enqueuePush: opts.enqueuePush,
        pushSend: false,
      },
      meta: {
        issueId: opts.issueId,
        productId: opts.productId,
        issueTitle: issue.title,
        productName: product.name,
        note: opts.note,
        operator: process.env.USER ?? process.env.USERNAME ?? null,
      },
    })
    .eq('id', run.id);

  console.log(
    JSON.stringify({
      result: 'ok',
      runId: run.id,
      link: {
        product_id: opts.productId,
        issue_id: opts.issueId,
        link_method: 'manual',
        confidence: 1.0,
        trust_tier: 'confirmed',
      },
      enqueued,
      enqueueSkipped,
      push_send: false,
    }),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ result: 'failed', error: String(e) }));
  process.exit(1);
});
