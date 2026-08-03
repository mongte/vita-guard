/**
 * issues-sync — Trust Watch ingest + link + Confirmed outbox enqueue (PR8).
 *
 * Design:
 * - Upsert issues → ordered link methods → enqueue issue_notifications (Confirmed only)
 * - **No Expo push send** (hard gate — PR9 issue-push)
 * - Live MFDS gated by FF_LIVE_MFDS_ISSUES / PHASE0_COUNSEL_EXIT
 * - Fixture / dry-run modes for Track A (no live scrape)
 *
 * Request body:
 *   { "mode": "incremental" | "fixture" | "dry_run", "records"?: RawRecord[] }
 *
 * Auth: x-cron-secret must match CRON_SECRET (401 otherwise).
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.8';

import { isCronAuthorized } from '../_shared/auth.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  FixtureMfdsIssuesAdapter,
  LiveMfdsIssuesAdapter,
  planEnqueuesForLink,
  planLinksForIssue,
  type IssueSyncStats,
  type NormalizedIssue,
  type OutboxStatus,
  type PlannedIssueLink,
  type ProductLinkCandidate,
  type RawRecord,
  type StackWatchRow,
  outboxPendingRow,
} from '../_shared/adapters/index.ts';

const JOB_NAME = 'issues-sync';
const WALL_MS = 140_000;
const SOURCE_SYSTEM = 'mfds_issues';

interface RequestBody {
  mode?: 'incremental' | 'fixture' | 'dry_run';
  records?: RawRecord[];
  /** When true, skip outbox enqueue (link-only). */
  skipEnqueue?: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }
  if (!isCronAuthorized(req)) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'server_misconfigured' }, 500);
  }

  let body: RequestBody = {};
  try {
    if (req.headers.get('content-type')?.includes('application/json')) {
      body = (await req.json()) as RequestBody;
    }
  } catch {
    body = {};
  }

  const mode = body.mode ?? 'incremental';
  const dryRun = mode === 'dry_run';
  const phase0Live =
    Deno.env.get('FF_LIVE_MFDS_ISSUES') === 'true' ||
    Deno.env.get('PHASE0_COUNSEL_EXIT') === 'true';

  const pageSize = Number.parseInt(
    Deno.env.get('ISSUES_PAGE_SIZE') ?? '100',
    10,
  ) || 100;
  const maxPages = Number.parseInt(
    Deno.env.get('ISSUES_MAX_PAGES') ?? '20',
    10,
  ) || 20;

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Overlap lock
  const { data: running } = await sb
    .from('ingest_runs')
    .select('id, started_at')
    .eq('job_name', JOB_NAME)
    .eq('status', 'running')
    .limit(1)
    .maybeSingle();

  if (running) {
    return jsonResponse(
      {
        error: 'already_running',
        runId: running.id,
        startedAt: running.started_at,
      },
      409,
    );
  }

  const { data: prev } = await sb
    .from('ingest_runs')
    .select('id, status, meta')
    .eq('job_name', JOB_NAME)
    .in('status', ['succeeded', 'partial'])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const cursor =
    prev?.meta && typeof prev.meta === 'object' && prev.meta !== null
      ? ((prev.meta as Record<string, unknown>).cursor as string | null) ?? null
      : null;

  const { data: run, error: runErr } = await sb
    .from('ingest_runs')
    .insert({
      job_name: JOB_NAME,
      source_system: SOURCE_SYSTEM,
      status: 'running',
      meta: {
        mode,
        cursorStart: cursor,
        live: phase0Live && mode === 'incremental',
        dryRun,
      },
    })
    .select('id')
    .single();

  if (runErr || !run) {
    return jsonResponse(
      { error: 'ingest_run_create_failed', detail: runErr?.message },
      500,
    );
  }

  const stats: IssueSyncStats = {
    processed: 0,
    upsertedIssues: 0,
    noopIssues: 0,
    skipped: 0,
    linkedProducts: 0,
    confirmedLinks: 0,
    possibleLinks: 0,
    opsOnlyLinks: 0,
    unlinked: 0,
    enqueuedNotifications: 0,
    enqueueSkipped: 0,
  };

  // Live incremental without Phase 0 exit → blocked (like catalog-sync)
  if (mode === 'incremental' && !phase0Live && !(body.records?.length)) {
    await sb
      .from('ingest_runs')
      .update({
        status: 'succeeded',
        finished_at: new Date().toISOString(),
        stats: {
          ...stats,
          skipped_reason: 'phase0_blocked',
          note: 'Live MFDS issues-sync disabled until counsel exit. Use mode=fixture|dry_run with records, or scripts/seed + test-issue-link.ts.',
        },
        meta: {
          mode,
          cursor,
          live: false,
          phase0Blocked: true,
          pushSend: false,
        },
        error_message: null,
      })
      .eq('id', run.id);

    return jsonResponse({
      ok: true,
      run_id: run.id,
      runId: run.id,
      upserted_issues: 0,
      linked_products: 0,
      enqueued_notifications: 0,
      status: 'succeeded',
      phase0Blocked: true,
      message:
        'Track B blocked: set FF_LIVE_MFDS_ISSUES=true only after Phase 0 counsel exit. Fixture/dry_run via body.records or offline scripts.',
      cursor,
      push_send: false,
    });
  }

  let failed: string | null = null;
  let nextCursor: string | null = cursor;
  let pages = 0;

  try {
    const products = await loadProductCandidates(sb);

    const recordsFromBody = Array.isArray(body.records) ? body.records : null;
    const useFixtureAdapter =
      mode === 'fixture' || mode === 'dry_run' || Boolean(recordsFromBody);

    if (useFixtureAdapter) {
      if (!recordsFromBody || recordsFromBody.length === 0) {
        // Empty fixture run still succeeds — offline scripts own bulk seed.
        await finishRun(sb, run.id, {
          status: 'succeeded',
          stats: {
            ...stats,
            note: 'fixture/dry_run with no body.records — no-op',
          },
          meta: {
            mode,
            dryRun,
            live: false,
            pushSend: false,
            emptyRecords: true,
          },
        });
        return jsonResponse({
          ok: true,
          run_id: run.id,
          runId: run.id,
          upserted_issues: 0,
          linked_products: 0,
          enqueued_notifications: 0,
          status: 'succeeded',
          dryRun,
          message: 'No records in body; nothing to process.',
          push_send: false,
        });
      }

      const adapter = new FixtureMfdsIssuesAdapter({
        records: recordsFromBody,
        pageSize,
      });
      let pageCursor: string | null = null;
      const started = Date.now();
      do {
        const page = await adapter.fetchPage(pageCursor);
        pages++;
        for (const raw of page.records) {
          const normalized = adapter.normalize(raw);
          if (!normalized) {
            stats.skipped++;
            continue;
          }
          stats.processed++;
          await processOneIssue(sb, {
            issue: normalized,
            products,
            stats,
            dryRun,
            skipEnqueue: body.skipEnqueue === true,
          });
        }
        pageCursor = page.nextCursor;
        nextCursor = pageCursor;
        if (pageCursor == null) break;
        if (pages >= maxPages || Date.now() - started >= WALL_MS) break;
      } while (true);
    } else {
      // Live incremental
      const adapter = new LiveMfdsIssuesAdapter({ phase0Exit: true });
      const started = Date.now();
      while (pages < maxPages && Date.now() - started < WALL_MS) {
        const page = await adapter.fetchPage(nextCursor);
        pages++;
        for (const raw of page.records) {
          const normalized = adapter.normalize(raw);
          if (!normalized) {
            stats.skipped++;
            continue;
          }
          stats.processed++;
          await processOneIssue(sb, {
            issue: normalized,
            products,
            stats,
            dryRun: false,
            skipEnqueue: body.skipEnqueue === true,
          });
        }
        nextCursor = page.nextCursor;
        if (nextCursor == null) break;
      }
    }
  } catch (e) {
    failed = e instanceof Error ? e.message : String(e);
  }

  const status = failed
    ? 'failed'
    : nextCursor != null && mode === 'incremental' && phase0Live
      ? 'partial'
      : 'succeeded';

  await finishRun(sb, run.id, {
    status,
    stats: { ...stats, pages },
    meta: {
      mode,
      cursor: nextCursor,
      cursorStart: cursor,
      live: phase0Live && mode === 'incremental',
      dryRun,
      pages,
      pageSize,
      maxPages,
      pushSend: false,
    },
    error_message: failed,
  });

  return jsonResponse({
    ok: !failed,
    run_id: run.id,
    runId: run.id,
    upserted_issues: stats.upsertedIssues,
    linked_products: stats.linkedProducts,
    enqueued_notifications: stats.enqueuedNotifications,
    status,
    stats,
    cursor: nextCursor,
    pages,
    error: failed,
    push_send: false,
    dry_run: dryRun,
  });
});

async function finishRun(
  sb: SupabaseClient,
  runId: string,
  opts: {
    status: string;
    stats: Record<string, unknown>;
    meta: Record<string, unknown>;
    error_message?: string | null;
  },
): Promise<void> {
  await sb
    .from('ingest_runs')
    .update({
      status: opts.status,
      finished_at: new Date().toISOString(),
      stats: opts.stats,
      meta: opts.meta,
      error_message: opts.error_message ?? null,
    })
    .eq('id', runId);
}

async function loadProductCandidates(
  sb: SupabaseClient,
): Promise<ProductLinkCandidate[]> {
  const { data, error } = await sb
    .from('products')
    .select(
      'id, name, brand_name, manufacturer_name, barcode, report_no',
    )
    .eq('is_active', true)
    .limit(5000);

  if (error) {
    throw new Error(`load_products_failed: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    brandName: (row.brand_name as string | null) ?? null,
    manufacturerName: (row.manufacturer_name as string | null) ?? null,
    barcode: (row.barcode as string | null) ?? null,
    reportNo: (row.report_no as string | null) ?? null,
  }));
}

async function processOneIssue(
  sb: SupabaseClient,
  opts: {
    issue: NormalizedIssue;
    products: ProductLinkCandidate[];
    stats: IssueSyncStats;
    dryRun: boolean;
    skipEnqueue: boolean;
  },
): Promise<void> {
  const { issue, products, stats, dryRun, skipEnqueue } = opts;

  // Load prior issue for reopen predicates
  const { data: prior } = await sb
    .from('issues')
    .select('id, status, content_hash')
    .eq('source_system', SOURCE_SYSTEM)
    .eq('external_key', issue.externalKey)
    .maybeSingle();

  const priorStatus = (prior?.status as string | undefined) ?? null;
  const priorHash = (prior?.content_hash as string | null) ?? null;
  const resolvedToActive =
    priorStatus === 'resolved' && issue.status === 'active';
  const contentHashChanged =
    Boolean(priorHash) &&
    Boolean(issue.contentHash) &&
    priorHash !== issue.contentHash;

  let issueId = (prior?.id as string | undefined) ?? issue.id;

  if (!dryRun) {
    const row = {
      issue_type: issue.issueType,
      status: issue.status,
      title: issue.title,
      summary: issue.summary ?? null,
      body: issue.body ?? null,
      source_system: SOURCE_SYSTEM,
      external_key: issue.externalKey,
      source_url: issue.sourceUrl ?? null,
      published_at: issue.publishedAt ?? null,
      raw_payload: issue.raw,
      content_hash: issue.contentHash ?? null,
      resolved_at:
        issue.status === 'resolved' ? new Date().toISOString() : null,
      ...(issue.id ? { id: issue.id } : {}),
    };

    const { data: upserted, error } = await sb
      .from('issues')
      .upsert(row, { onConflict: 'source_system,external_key' })
      .select('id')
      .single();

    if (error) {
      throw new Error(`issue_upsert_failed: ${error.message}`);
    }
    issueId = upserted.id as string;
    stats.upsertedIssues++;
  } else {
    // Dry-run: keep prior id or synthetic placeholder
    if (!issueId) {
      issueId = `dryrun:${issue.externalKey}`;
    }
    stats.upsertedIssues++;
  }

  if (!issueId) {
    stats.skipped++;
    return;
  }

  const links = planLinksForIssue(
    { ...issue, id: issueId },
    products,
  );

  if (links.length === 0) {
    stats.unlinked++;
    return;
  }

  for (const link of links) {
    await applyLink(sb, {
      link: { ...link, issueId },
      dryRun,
      stats,
      skipEnqueue,
      issueStatus: issue.status,
      resolvedToActive,
      contentHashChanged,
    });
  }
}

async function applyLink(
  sb: SupabaseClient,
  opts: {
    link: PlannedIssueLink;
    dryRun: boolean;
    stats: IssueSyncStats;
    skipEnqueue: boolean;
    issueStatus: NormalizedIssue['status'];
    resolvedToActive: boolean;
    contentHashChanged: boolean;
  },
): Promise<void> {
  const {
    link,
    dryRun,
    stats,
    skipEnqueue,
    issueStatus,
    resolvedToActive,
    contentHashChanged,
  } = opts;

  if (link.trustTier === 'confirmed') stats.confirmedLinks++;
  else if (link.trustTier === 'possible') stats.possibleLinks++;
  else stats.opsOnlyLinks++;

  if (!dryRun && link.issueId) {
    const { error } = await sb.from('product_issue_links').upsert(
      {
        product_id: link.productId,
        issue_id: link.issueId,
        link_method: link.linkMethod,
        confidence: link.confidence,
        manufacturer_matched: link.manufacturerMatched,
      },
      { onConflict: 'product_id,issue_id' },
    );
    if (error) {
      throw new Error(`link_upsert_failed: ${error.message}`);
    }
  }

  stats.linkedProducts++;

  if (skipEnqueue || !link.pushEligible || link.trustTier !== 'confirmed') {
    if (!link.pushEligible || link.trustTier !== 'confirmed') {
      stats.enqueueSkipped++;
    }
    return;
  }

  // Confirmed only — enqueue (no send)
  if (dryRun || !link.issueId) {
    // Count hypothetical enqueues against watch stacks when dry-run
    stats.enqueuedNotifications++;
    return;
  }

  const { data: stacks, error: stackErr } = await sb
    .from('user_stack_items')
    .select('id, user_id, product_id, is_active, watch_enabled')
    .eq('product_id', link.productId)
    .eq('is_active', true)
    .eq('watch_enabled', true);

  if (stackErr) {
    throw new Error(`stack_load_failed: ${stackErr.message}`);
  }

  const stackRows: StackWatchRow[] = (stacks ?? []).map((s) => ({
    userId: s.user_id as string,
    stackItemId: s.id as string,
    productId: s.product_id as string,
    isActive: Boolean(s.is_active),
    watchEnabled: Boolean(s.watch_enabled),
  }));

  if (stackRows.length === 0) {
    stats.enqueueSkipped++;
    return;
  }

  const userIds = stackRows.map((s) => s.userId);
  const { data: existing, error: exErr } = await sb
    .from('issue_notifications')
    .select('user_id, issue_id, product_id, status')
    .eq('issue_id', link.issueId)
    .eq('product_id', link.productId)
    .in('user_id', userIds);

  if (exErr) {
    throw new Error(`outbox_load_failed: ${exErr.message}`);
  }

  const decisions = planEnqueuesForLink({
    ctx: {
      issueId: link.issueId,
      productId: link.productId,
      issueStatus,
      resolvedToActive,
      contentHashChanged,
      link,
    },
    stacks: stackRows,
    existingRows: (existing ?? []).map((r) => ({
      userId: r.user_id as string,
      issueId: r.issue_id as string,
      productId: r.product_id as string,
      status: r.status as OutboxStatus,
    })),
  });

  for (const d of decisions) {
    if (d.action === 'skip') {
      stats.enqueueSkipped++;
      continue;
    }

    const row = outboxPendingRow({
      userId: d.userId!,
      issueId: d.issueId,
      productId: d.productId,
      stackItemId: d.stackItemId ?? null,
    });

    if (d.action === 'insert_pending') {
      const { error } = await sb.from('issue_notifications').upsert(row, {
        onConflict: 'user_id,issue_id,product_id',
        ignoreDuplicates: false,
      });
      if (error) {
        // If row exists and is pending/sending, unique conflict path is fine to skip
        stats.enqueueSkipped++;
        continue;
      }
      stats.enqueuedNotifications++;
      continue;
    }

    // reopen_pending: only update when status in reopened set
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

    if (upErr) {
      throw new Error(`outbox_reopen_failed: ${upErr.message}`);
    }
    if (updated && updated.length > 0) {
      stats.enqueuedNotifications++;
    } else {
      stats.enqueueSkipped++;
    }
  }
}
