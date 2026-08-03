/**
 * catalog-sync — incremental Edge job (design § Incremental catalog-sync).
 *
 * Rules:
 * - Cursor from latest successful/partial ingest_runs.meta.cursor (job_name=catalog-sync)
 * - Page size via CATALOG_PAGE_SIZE (default 100)
 * - Max pages / invocation via CATALOG_MAX_PAGES (default 20) or ~120s wall
 * - status=partial if nextCursor != null; succeeded if exhausted
 * - Full dump is scripts/seed-catalog.ts only — never this Edge daily job
 * - Live MFDS blocked until Phase 0 counsel exit (FF_LIVE_MFDS_CATALOG=true)
 *
 * Auth: x-cron-secret must match CRON_SECRET (401 otherwise).
 *
 * Cron (commented until Vault secrets exist) — see
 * supabase/migrations/20260803160000_catalog_sync_cron_comment.sql
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.8';

import { isCronAuthorized } from '../_shared/auth.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { LiveMfdsCatalogAdapter } from '../_shared/adapters/mfds_catalog.ts';
import { planMerge } from '../_shared/adapters/merge.ts';
import type { IngestStats } from '../_shared/adapters/types.ts';

const JOB_NAME = 'catalog-sync';
const WALL_MS = 120_000;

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

  const phase0Live =
    Deno.env.get('FF_LIVE_MFDS_CATALOG') === 'true' ||
    Deno.env.get('PHASE0_COUNSEL_EXIT') === 'true';

  const pageSize = Number.parseInt(
    Deno.env.get('CATALOG_PAGE_SIZE') ?? '100',
    10,
  ) || 100;
  const maxPages = Number.parseInt(
    Deno.env.get('CATALOG_MAX_PAGES') ?? '20',
    10,
  ) || 20;

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Overlap lock: reject if another catalog-sync is running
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

  // Load cursor from latest successful/partial run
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
      source_system: 'mfds_catalog',
      status: 'running',
      meta: {
        mode: 'incremental',
        cursorStart: cursor,
        live: phase0Live,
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

  const stats: IngestStats = {
    processed: 0,
    created: 0,
    updated: 0,
    noop: 0,
    skipped: 0,
    conflicts: 0,
    claimsWiped: 0,
    claimsFillEmpty: 0,
    claimsRetained: 0,
  };

  // Track B gate: no live MFDS without Phase 0 exit
  if (!phase0Live) {
    await sb
      .from('ingest_runs')
      .update({
        status: 'succeeded',
        finished_at: new Date().toISOString(),
        stats: {
          ...stats,
          skipped_reason: 'phase0_blocked',
          note: 'Live MFDS catalog-sync disabled until counsel exit. Use scripts/seed-catalog.ts fixtures for Track A.',
        },
        meta: {
          mode: 'incremental',
          cursor: cursor,
          live: false,
          phase0Blocked: true,
        },
        error_message: null,
      })
      .eq('id', run.id);

    return jsonResponse({
      ok: true,
      runId: run.id,
      status: 'succeeded',
      phase0Blocked: true,
      message:
        'Track B blocked: set FF_LIVE_MFDS_CATALOG=true only after Phase 0 counsel exit. Fixture seed is scripts/seed-catalog.ts.',
      cursor,
    });
  }

  const adapter = new LiveMfdsCatalogAdapter({
    phase0Exit: true,
    pageSize,
  });

  const started = Date.now();
  let nextCursor: string | null = cursor;
  let pages = 0;
  let failed: string | null = null;

  try {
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
        // Full DB merge wiring lands with live client; planMerge shape is ready.
        // Placeholder: count only until live OpenAPI + DB lookup helpers land post–Phase 0.
        void planMerge;
        stats.noop++;
      }
      nextCursor = page.nextCursor;
      if (nextCursor == null) break;
    }
  } catch (e) {
    failed = e instanceof Error ? e.message : String(e);
  }

  const status = failed
    ? 'failed'
    : nextCursor != null
      ? 'partial'
      : 'succeeded';

  await sb
    .from('ingest_runs')
    .update({
      status,
      finished_at: new Date().toISOString(),
      stats: { ...stats, pages },
      meta: {
        mode: 'incremental',
        cursor: nextCursor,
        cursorStart: cursor,
        live: true,
        pages,
        pageSize,
        maxPages,
      },
      error_message: failed,
    })
    .eq('id', run.id);

  return jsonResponse({
    ok: !failed,
    runId: run.id,
    status,
    stats,
    cursor: nextCursor,
    pages,
    error: failed,
  });
});
