#!/usr/bin/env npx tsx
/**
 * scripts/seed-catalog.ts
 *
 * Offline-first catalog seed from scripts/fixtures/*.
 * Default: **dry-run** (no network, no DB writes).
 *
 * Usage:
 *   npx tsx scripts/seed-catalog.ts
 *   npx tsx scripts/seed-catalog.ts --limit 20
 *   npx tsx scripts/seed-catalog.ts --apply   # requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *   npx tsx scripts/seed-catalog.ts --sql-out /tmp/seed.sql
 *   npx tsx scripts/seed-catalog.ts --perf    # note for N≥10k harness (fixture expand later)
 *
 * Env (apply only):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * Track B / live MFDS is NOT used here. Fixture-only.
 */

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  applyMergeInMemory,
  emptyIndexes,
  planMerge,
} from '../supabase/functions/_shared/adapters/merge.ts';
import {
  FixtureMfdsCatalogAdapter,
  fixtureProductToRaw,
} from '../supabase/functions/_shared/adapters/mfds_catalog.ts';
import { FixtureBarcodeMapAdapter } from '../supabase/functions/_shared/adapters/barcode_map.ts';
import type {
  IngestStats,
  NormalizedProduct,
  SourceSystem,
} from '../supabase/functions/_shared/adapters/types.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const FIXTURES = join(ROOT, 'scripts', 'fixtures');

interface CliOptions {
  apply: boolean;
  dryRun: boolean;
  limit: number | null;
  sqlOut: string | null;
  perf: boolean;
  includeBarcodeMap: boolean;
  includeIssues: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    apply: false,
    dryRun: true,
    limit: null,
    sqlOut: null,
    perf: false,
    includeBarcodeMap: true,
    includeIssues: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--apply') {
      opts.apply = true;
      opts.dryRun = false;
    } else if (a === '--dry-run') {
      opts.dryRun = true;
      opts.apply = false;
    } else if (a === '--limit') {
      opts.limit = Number.parseInt(argv[++i] ?? '0', 10) || null;
    } else if (a === '--sql-out') {
      opts.sqlOut = argv[++i] ?? null;
    } else if (a === '--perf') {
      opts.perf = true;
    } else if (a === '--no-barcode-map') {
      opts.includeBarcodeMap = false;
    } else if (a === '--issues') {
      opts.includeIssues = true;
    } else if (a === '--help' || a === '-h') {
      printHelp();
      process.exit(0);
    }
  }
  return opts;
}

function printHelp(): void {
  console.log(`seed-catalog.ts — fixture catalog seed (offline dry-run default)

Options:
  --dry-run          Plan only (default)
  --apply            Write via Supabase service role
  --limit N          Process at most N mfds_catalog products
  --sql-out PATH     Emit SQL inserts for products/claims/ingredients/links
  --perf             Print perf-seed notes (N≥10k harness placeholder)
  --no-barcode-map   Skip barcode_map secondary pass (claims authority gate)
  --issues           Also plan issue fixtures (no live MFDS)
`);
}

function loadJson<T>(name: string): T {
  const path = join(FIXTURES, name);
  if (!existsSync(path)) {
    throw new Error(`Missing fixture: ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'object') {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

interface PlannedRow {
  id: string;
  product: NormalizedProduct;
  source: SourceSystem;
  action: string;
  wipeClaims: boolean;
  fillEmptyClaims: boolean;
  /** Claims to write (decision.claims — not spoiler product.claims when retained). */
  claimsToWrite: NormalizedProduct['claims'];
  claimsRetained: boolean;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  console.log(
    JSON.stringify({
      job: 'seed-catalog',
      mode: opts.apply ? 'apply' : 'dry-run',
      fixtures: FIXTURES,
      offline: true,
      liveMfds: false,
    }),
  );

  const productsFile = loadJson<{
    meta: Record<string, unknown>;
    products: Array<Record<string, unknown>>;
  }>('products.normalized.json');

  let productRows = productsFile.products;
  if (opts.limit != null) {
    productRows = productRows.slice(0, opts.limit);
  }

  if (productRows.length < 10 && opts.limit == null) {
    throw new Error(
      `Fixture product count ${productRows.length} < 10 — expected ≥10 (design gate).`,
    );
  }

  const catalogRaws = productRows.map((row) => fixtureProductToRaw(row));
  const catalogAdapter = new FixtureMfdsCatalogAdapter({
    records: catalogRaws,
    pageSize: 500,
  });

  const indexes = emptyIndexes();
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

  const planned: PlannedRow[] = [];
  const newId = () => randomUUID();

  // --- Pass 1: mfds_catalog (claims-authoritative) ---
  let cursor: string | null = null;
  do {
    const page = await catalogAdapter.fetchPage(cursor);
    for (const raw of page.records) {
      const normalized = catalogAdapter.normalize(raw);
      if (!normalized) {
        stats.skipped++;
        continue;
      }
      stats.processed++;
      const decision = planMerge(normalized, 'mfds_catalog', indexes);
      if (decision.conflict) stats.conflicts++;
      const id = applyMergeInMemory(
        decision,
        normalized,
        'mfds_catalog',
        indexes,
        newId,
      );
      if (decision.action === 'create') stats.created++;
      else if (decision.action === 'update') stats.updated++;
      else stats.noop++;
      if (decision.wipeClaims) stats.claimsWiped++;
      planned.push({
        id,
        product: { ...normalized, id },
        source: 'mfds_catalog',
        action: decision.action,
        wipeClaims: decision.wipeClaims,
        fillEmptyClaims: decision.fillEmptyClaims,
        claimsToWrite: decision.claims,
        claimsRetained: false,
      });
    }
    cursor = page.nextCursor;
  } while (cursor);

  // --- Pass 2: barcode_map (fill-empty only; must retain MFDS claims) ---
  if (opts.includeBarcodeMap) {
    const rawSamples = loadJson<{
      samples: Array<Record<string, unknown>>;
    }>('raw_mfds_catalog_samples.json');

    const barcodeRaws = rawSamples.samples
      .filter((s) => s.source === 'barcode_map')
      .map((s) => ({
        source: 'barcode_map' as const,
        sourceRecordId: String(s.sourceRecordId ?? ''),
        payload: (s.payload as Record<string, unknown>) ?? {},
        fetchedAt: String(s.fetchedAt ?? new Date().toISOString()),
      }));

    // Synthetic secondary pass for claims_authority fixture:
    // barcode_map with spoiler claim for product 비타민D 2000IU (barcode 8807777123456)
    if (barcodeRaws.length === 0) {
      barcodeRaws.push({
        source: 'barcode_map',
        sourceRecordId: 'bcmap:8807777123456',
        payload: {
          BAR_CD: '8807777123456',
          PRDLST_NM: '비타민D 2000IU',
          claimText: 'SPOILER_CLAIM_MUST_NOT_REPLACE_MFDS',
          SOURCE_RECORD_ID: 'bcmap:8807777123456',
        },
        fetchedAt: new Date().toISOString(),
      });
    } else {
      // Ensure spoiler claim present for gate test
      for (const r of barcodeRaws) {
        if (!r.payload.claimText) {
          r.payload.claimText = 'SPOILER_CLAIM_MUST_NOT_REPLACE_MFDS';
        }
      }
    }

    const bcAdapter = new FixtureBarcodeMapAdapter({ records: barcodeRaws });
    const bcPage = await bcAdapter.fetchPage(null);
    for (const raw of bcPage.records) {
      const normalized = bcAdapter.normalize(raw);
      if (!normalized) {
        stats.skipped++;
        continue;
      }
      stats.processed++;
      const before = indexes.byBarcode.get(normalized.barcode ?? '');
      const existingClaims = before
        ? indexes.products.get(before)?.claimCount ?? 0
        : 0;

      const decision = planMerge(normalized, 'barcode_map', indexes);
      if (decision.conflict) stats.conflicts++;
      const id = applyMergeInMemory(
        decision,
        normalized,
        'barcode_map',
        indexes,
        newId,
      );

      if (decision.action === 'create') stats.created++;
      else if (decision.action === 'update') stats.updated++;
      else stats.noop++;

      if (decision.fillEmptyClaims) stats.claimsFillEmpty++;
      if (
        existingClaims > 0 &&
        !decision.wipeClaims &&
        decision.claims.length === 0
      ) {
        stats.claimsRetained++;
      }

      planned.push({
        id,
        product: { ...normalized, id },
        source: 'barcode_map',
        action: decision.action,
        wipeClaims: decision.wipeClaims,
        fillEmptyClaims: decision.fillEmptyClaims,
        claimsToWrite: decision.claims,
        claimsRetained:
          existingClaims > 0 &&
          !decision.wipeClaims &&
          decision.claims.length === 0,
      });
    }
  }

  // Gate: ≥10 products from full fixture seed (skip when --limit shrinks the batch)
  const productCount = indexes.products.size;
  if (opts.limit == null && productCount < 10) {
    throw new Error(
      `Seed produced ${productCount} products; need ≥10 (fixtures have ${productsFile.products.length}).`,
    );
  }

  // Claims authority gate (Issue 30): barcode_map must not wipe MFDS claims
  const authority = planned.filter(
    (p) =>
      p.source === 'barcode_map' &&
      p.product.barcode === '8807777123456',
  );
  for (const row of authority) {
    if (row.wipeClaims) {
      throw new Error(
        'CLAIMS_AUTHORITY_FAIL: barcode_map attempted wipeClaims on 8807777123456',
      );
    }
    if (!row.claimsRetained && !row.fillEmptyClaims) {
      // retained path expected when MFDS claims already present
      const existing = indexes.products.get(row.id);
      if ((existing?.claimCount ?? 0) === 0) {
        throw new Error(
          'CLAIMS_AUTHORITY_FAIL: expected MFDS claims on barcode collide product',
        );
      }
    }
  }

  const summary = {
    products: productCount,
    stats,
    claimsAuthoritySamples: authority.map((a) => ({
      id: a.id,
      action: a.action,
      wipeClaims: a.wipeClaims,
      fillEmptyClaims: a.fillEmptyClaims,
      claimsRetained: a.claimsRetained,
      barcode: a.product.barcode,
    })),
    sampleNames: [...indexes.products.values()]
      .slice(0, 5)
      .map((p) => p.scalars.name),
  };

  console.log(JSON.stringify({ result: 'ok', summary }, null, 2));

  if (opts.perf) {
    console.log(
      JSON.stringify({
        perf: {
          note: 'M2 gate: expand fixtures or synthetic generator to N≥10_000 then run scripts/perf-match-baseline.ts',
          currentN: productCount,
          targetN: 10_000,
          artifact: 'docs/perf-baseline.md',
        },
      }),
    );
  }

  if (opts.sqlOut) {
    const sql = emitSql(indexes, planned);
    writeFileSync(opts.sqlOut, sql, 'utf8');
    console.log(JSON.stringify({ sqlOut: opts.sqlOut, bytes: sql.length }));
  }

  if (opts.apply) {
    await applyToSupabase(indexes, planned);
  } else {
    console.log(
      JSON.stringify({
        dryRun: true,
        hint: 'Re-run with --apply and SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to write.',
      }),
    );
  }
}

function emitSql(
  indexes: ReturnType<typeof emptyIndexes>,
  planned: PlannedRow[],
): string {
  const lines: string[] = [
    '-- Generated by scripts/seed-catalog.ts (fixture seed)',
    '-- Offline; no live MFDS. Service-role / migration role only.',
    'begin;',
  ];

  // Prefer first authoritative plan row per product for claims
  const byId = new Map<string, PlannedRow>();
  for (const row of planned) {
    if (row.source === 'mfds_catalog') {
      byId.set(row.id, row);
    } else if (!byId.has(row.id)) {
      byId.set(row.id, row);
    }
  }

  for (const [id, existing] of indexes.products) {
    const s = existing.scalars;
    const plan = byId.get(id);
    lines.push(
      `insert into public.products (
  id, name, brand_name, manufacturer_name, barcode, report_no,
  daily_dose_text, how_to_take_text, timing_text, min_interval_hours, form,
  is_active, is_searchable, data_completeness, content_hash, last_synced_at
) values (
  ${sqlLiteral(id)},
  ${sqlLiteral(s.name)},
  ${sqlLiteral(s.brandName ?? null)},
  ${sqlLiteral(s.manufacturerName ?? null)},
  ${sqlLiteral(s.barcode ?? null)},
  ${sqlLiteral(s.reportNo ?? null)},
  ${sqlLiteral(s.dailyDoseText ?? null)},
  ${sqlLiteral(s.howToTakeText ?? null)},
  ${sqlLiteral(s.timingText ?? null)},
  ${sqlLiteral(s.minIntervalHours ?? null)},
  ${sqlLiteral(s.form ?? null)},
  ${sqlLiteral(s.isActive ?? true)},
  ${sqlLiteral(s.isSearchable ?? true)},
  ${sqlLiteral(s.dataCompleteness ?? 0)},
  ${sqlLiteral(s.contentHash)},
  now()
) on conflict (id) do update set
  name = excluded.name,
  brand_name = excluded.brand_name,
  manufacturer_name = excluded.manufacturer_name,
  barcode = excluded.barcode,
  report_no = excluded.report_no,
  daily_dose_text = excluded.daily_dose_text,
  how_to_take_text = excluded.how_to_take_text,
  timing_text = excluded.timing_text,
  min_interval_hours = excluded.min_interval_hours,
  form = excluded.form,
  is_active = excluded.is_active,
  is_searchable = excluded.is_searchable,
  data_completeness = excluded.data_completeness,
  content_hash = excluded.content_hash,
  last_synced_at = now(),
  updated_at = now();`,
    );

    for (const ing of plan?.product.ingredients ?? []) {
      const norm = ing.name.trim().toLowerCase();
      const ingId = createHash('sha256').update(norm, 'utf8').digest('hex').replace(
        /^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,
        '$1-$2-$3-$4-$5',
      );
      lines.push(
        `insert into public.ingredients (id, name)
values (${sqlLiteral(ingId)}, ${sqlLiteral(ing.name)})
on conflict (name_normalized) do update set name = excluded.name;`,
      );
      lines.push(
        `insert into public.product_ingredients (product_id, ingredient_id, amount_value, amount_unit, amount_text, is_primary)
select ${sqlLiteral(id)}, i.id, ${sqlLiteral(ing.amountValue ?? null)}, ${sqlLiteral(ing.amountUnit ?? null)}, ${sqlLiteral(ing.amountText ?? null)}, ${sqlLiteral(ing.isPrimary ?? false)}
from public.ingredients i where i.name_normalized = ${sqlLiteral(norm)}
on conflict (product_id, ingredient_id) do update set
  amount_value = excluded.amount_value,
  amount_unit = excluded.amount_unit,
  amount_text = excluded.amount_text,
  is_primary = excluded.is_primary;`,
      );
    }
  }

  // Claims writes: wipe-replace (authoritative) or fill-empty (secondary) only.
  // Use claimsToWrite (decision.claims), never spoiler product.claims when retained.
  for (const row of planned) {
    if (row.action === 'noop') continue;
    if (row.wipeClaims) {
      lines.push(
        `delete from public.product_claims where product_id = ${sqlLiteral(row.id)};`,
      );
      for (const c of row.claimsToWrite) {
        lines.push(
          `insert into public.product_claims (product_id, claim_text, claim_code, source_system)
values (${sqlLiteral(row.id)}, ${sqlLiteral(c.claimText)}, ${sqlLiteral(c.claimCode ?? null)}, ${sqlLiteral(c.sourceSystem)});`,
        );
      }
    } else if (row.fillEmptyClaims && row.claimsToWrite.length > 0) {
      // No DELETE — insert only when product currently has zero claims.
      for (const c of row.claimsToWrite) {
        lines.push(
          `insert into public.product_claims (product_id, claim_text, claim_code, source_system)
values (${sqlLiteral(row.id)}, ${sqlLiteral(c.claimText)}, ${sqlLiteral(c.claimCode ?? null)}, ${sqlLiteral(c.sourceSystem)});`,
        );
      }
    }
  }

  // Source links from all planned rows (including product-body noop)
  for (const row of planned) {
    lines.push(
      `insert into public.product_source_links (product_id, source_system, external_key, raw_payload, last_seen_at)
values (
  ${sqlLiteral(row.id)},
  ${sqlLiteral(row.source)},
  ${sqlLiteral(row.product.externalKey)},
  ${sqlLiteral(row.product.raw)},
  now()
) on conflict (source_system, external_key) do update set
  product_id = excluded.product_id,
  raw_payload = excluded.raw_payload,
  last_seen_at = now(),
  raw_payload_expires_at = now() + interval '90 days';`,
    );
  }

  lines.push(
    `insert into public.ingest_runs (job_name, source_system, status, finished_at, stats, meta)
values (
  'seed-catalog',
  'mfds_catalog',
  'succeeded',
  now(),
  ${sqlLiteral({ products: indexes.products.size, fixture: true })}::jsonb,
  ${sqlLiteral({ mode: 'fixture', offline: true })}::jsonb
);`,
  );

  lines.push('commit;');
  return lines.join('\n');
}

async function applyToSupabase(
  indexes: ReturnType<typeof emptyIndexes>,
  planned: PlannedRow[],
): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required for --apply',
    );
  }

  // Dynamic import so dry-run needs no dependency install of supabase-js if unused.
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: run, error: runErr } = await sb
    .from('ingest_runs')
    .insert({
      job_name: 'seed-catalog',
      source_system: 'mfds_catalog',
      status: 'running',
      meta: { mode: 'fixture', offline: true },
    })
    .select('id')
    .single();
  if (runErr) throw runErr;

  let created = 0;
  let updated = 0;

  // Upsert products
  for (const [id, existing] of indexes.products) {
    const s = existing.scalars;
    const row = {
      id,
      name: s.name,
      brand_name: s.brandName ?? null,
      manufacturer_name: s.manufacturerName ?? null,
      barcode: s.barcode ?? null,
      report_no: s.reportNo ?? null,
      daily_dose_text: s.dailyDoseText ?? null,
      how_to_take_text: s.howToTakeText ?? null,
      timing_text: s.timingText ?? null,
      min_interval_hours: s.minIntervalHours ?? null,
      form: s.form ?? null,
      is_active: s.isActive ?? true,
      is_searchable: s.isSearchable ?? true,
      data_completeness: s.dataCompleteness ?? 0,
      content_hash: s.contentHash,
      last_synced_at: new Date().toISOString(),
    };
    const { error } = await sb.from('products').upsert(row, { onConflict: 'id' });
    if (error) throw error;
    created++;
  }

  // Claims: wipe-replace (authoritative) OR fill-empty insert (secondary).
  for (const plan of planned) {
    if (plan.action === 'noop') continue;

    if (plan.wipeClaims) {
      const { error: delErr } = await sb
        .from('product_claims')
        .delete()
        .eq('product_id', plan.id);
      if (delErr) throw delErr;
      if (plan.claimsToWrite.length > 0) {
        const { error: insErr } = await sb.from('product_claims').insert(
          plan.claimsToWrite.map((c) => ({
            product_id: plan.id,
            claim_text: c.claimText,
            claim_code: c.claimCode ?? null,
            source_system: c.sourceSystem,
          })),
        );
        if (insErr) throw insErr;
      }
    } else if (plan.fillEmptyClaims && plan.claimsToWrite.length > 0) {
      // Never DELETE — fill-empty only.
      const { error: insErr } = await sb.from('product_claims').insert(
        plan.claimsToWrite.map((c) => ({
          product_id: plan.id,
          claim_text: c.claimText,
          claim_code: c.claimCode ?? null,
          source_system: c.sourceSystem,
        })),
      );
      if (insErr) throw insErr;
    }

    // Ingredients: upsert amounts (authoritative wipe-missing is follow-up).
    if (plan.product.ingredients.length > 0 && plan.source === 'mfds_catalog') {
      for (const ing of plan.product.ingredients) {
        const { data: found, error: findErr } = await sb
          .from('ingredients')
          .select('id')
          .eq('name_normalized', ing.name.trim().toLowerCase())
          .maybeSingle();
        if (findErr) throw findErr;
        let ingredientId = found?.id as string | undefined;
        if (!ingredientId) {
          const { data: createdIng, error: cErr } = await sb
            .from('ingredients')
            .insert({ name: ing.name })
            .select('id')
            .single();
          if (cErr) throw cErr;
          ingredientId = createdIng!.id;
        }
        await sb.from('product_ingredients').upsert({
          product_id: plan.id,
          ingredient_id: ingredientId,
          amount_value: ing.amountValue ?? null,
          amount_unit: ing.amountUnit ?? null,
          amount_text: ing.amountText ?? null,
          is_primary: ing.isPrimary ?? false,
        });
      }
    }
  }

  // Source links (mfds + barcode_map)
  for (const plan of planned) {
    const { error } = await sb.from('product_source_links').upsert(
      {
        product_id: plan.id,
        source_system: plan.source,
        external_key: plan.product.externalKey,
        raw_payload: plan.product.raw,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'source_system,external_key' },
    );
    if (error) throw error;
  }

  await sb
    .from('ingest_runs')
    .update({
      status: 'succeeded',
      finished_at: new Date().toISOString(),
      stats: {
        products: indexes.products.size,
        created,
        updated,
        fixture: true,
      },
    })
    .eq('id', run.id);

  console.log(
    JSON.stringify({
      apply: 'succeeded',
      ingestRunId: run.id,
      products: indexes.products.size,
    }),
  );
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      result: 'error',
      message: err instanceof Error ? err.message : String(err),
    }),
  );
  process.exit(1);
});
