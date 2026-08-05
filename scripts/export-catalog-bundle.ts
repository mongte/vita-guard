#!/usr/bin/env npx tsx
/**
 * Export catalog → offline mobile JSON bundle (app-update process).
 *
 * Size is NOT constrained: full active catalog (incl. claims + ingredients).
 *
 *   pnpm catalog:export:fixtures   # from scripts/fixtures (no DB)
 *   pnpm catalog:export --from-db  # SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *
 * Default out: apps/mobile/assets/catalog/products.bundle.json
 *
 * @see docs/design-catalog-resolve-cascade.md
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DEFAULT_OUT = join(ROOT, 'apps/mobile/assets/catalog/products.bundle.json');
const FIXTURES = join(ROOT, 'scripts/fixtures/products.normalized.json');

type OfflineClaim = {
  claim_text: string;
  claim_code: string | null;
  source_system: string | null;
};

type OfflineIngredient = {
  name: string;
  amount_text: string | null;
  amount_value: number | null;
  amount_unit: string | null;
  is_primary: boolean | null;
};

type OfflineCard = {
  product_id: string;
  name: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  barcode: string | null;
  report_no: string | null;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  timing_text: string | null;
  min_interval_hours: number | null;
  form: string | null;
  image_url: string | null;
  data_completeness: number | null;
  claims: OfflineClaim[];
  ingredients: OfflineIngredient[];
  name_original?: string | null;
  translation_status?: string | null;
};

type Bundle = {
  version: number;
  generatedAt: string;
  source: string;
  /** Policy: full catalog dump — no size budget. */
  policy: 'full_catalog';
  count: number;
  byBarcode: Record<string, string>;
  /** Optional secondary index by report_no → product_id[] */
  byReportNo: Record<string, string[]>;
  products: Record<string, OfflineCard>;
};

type Cli = {
  fromDb: boolean;
  fromFixtures: boolean;
  out: string;
  limit: number | null;
};

function parseArgs(argv: string[]): Cli {
  const cli: Cli = {
    fromDb: false,
    fromFixtures: true,
    out: DEFAULT_OUT,
    limit: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--from-db') {
      cli.fromDb = true;
      cli.fromFixtures = false;
    } else if (a === '--from-fixtures') {
      cli.fromFixtures = true;
      cli.fromDb = false;
    } else if (a === '--out') {
      cli.out = resolve(argv[++i] ?? DEFAULT_OUT);
    } else if (a === '--limit') {
      cli.limit = Number.parseInt(argv[++i] ?? '0', 10) || null;
    } else if (a === '--help' || a === '-h') {
      console.log(`export-catalog-bundle.ts  (full catalog, no size budget)

  --from-fixtures   Build from scripts/fixtures (default)
  --from-db         Pull ALL active+searchable products via service role
                    (products + product_claims + product_ingredients/ingredients)
  --out PATH        Output bundle path
  --limit N         Dev only: cap product count
`);
      process.exit(0);
    }
  }
  return cli;
}

function digits(barcode: string | null | undefined): string | null {
  if (!barcode) return null;
  const d = String(barcode).replace(/\D/g, '');
  return d.length ? d : null;
}

function buildBundle(rows: OfflineCard[], source: string): Bundle {
  const byBarcode: Record<string, string> = {};
  const byReportNo: Record<string, string[]> = {};
  const products: Record<string, OfflineCard> = {};
  for (const r of rows) {
    products[r.product_id] = r;
    const b = digits(r.barcode);
    if (b) byBarcode[b] = r.product_id;
    const rn = r.report_no?.trim();
    if (rn) {
      (byReportNo[rn] ??= []).push(r.product_id);
    }
  }
  return {
    version: 2,
    generatedAt: new Date().toISOString(),
    source,
    policy: 'full_catalog',
    count: rows.length,
    byBarcode,
    byReportNo,
    products,
  };
}

function fromFixtures(limit: number | null): OfflineCard[] {
  if (!existsSync(FIXTURES)) {
    throw new Error(`Missing fixtures: ${FIXTURES}`);
  }
  const raw = JSON.parse(readFileSync(FIXTURES, 'utf8')) as {
    products?: Array<Record<string, unknown>>;
  };
  let list = raw.products ?? [];
  if (limit != null) list = list.slice(0, limit);

  return list
    .map((p) => {
      const id = String(p.id ?? '');
      const claimsRaw = (p.claims as Array<Record<string, unknown>>) ?? [];
      const ingsRaw = (p.ingredients as Array<Record<string, unknown>>) ?? [];
      return {
        product_id: id,
        name: String(p.name ?? ''),
        brand_name: (p.brandName as string) ?? (p.brand_name as string) ?? null,
        manufacturer_name:
          (p.manufacturerName as string) ?? (p.manufacturer_name as string) ?? null,
        barcode: digits((p.barcode as string) ?? null),
        report_no: (p.reportNo as string) ?? (p.report_no as string) ?? null,
        daily_dose_text:
          (p.dailyDoseText as string) ?? (p.daily_dose_text as string) ?? null,
        how_to_take_text:
          (p.howToTakeText as string) ?? (p.how_to_take_text as string) ?? null,
        timing_text: (p.timingText as string) ?? (p.timing_text as string) ?? null,
        min_interval_hours:
          (p.minIntervalHours as number) ??
          (p.min_interval_hours as number) ??
          null,
        form: (p.form as string) ?? null,
        image_url: (p.imageUrl as string) ?? (p.image_url as string) ?? null,
        data_completeness:
          (p.dataCompleteness as number) ??
          (p.data_completeness as number) ??
          null,
        name_original:
          (p.nameOriginal as string) ?? (p.name_original as string) ?? null,
        translation_status:
          (p.translationStatus as string) ??
          (p.translation_status as string) ??
          null,
        claims: claimsRaw.map((c) => ({
          claim_text: String(c.claimText ?? c.claim_text ?? ''),
          claim_code: (c.claimCode as string) ?? (c.claim_code as string) ?? null,
          source_system:
            (c.sourceSystem as string) ?? (c.source_system as string) ?? null,
        })),
        ingredients: ingsRaw.map((i) => ({
          name: String(i.name ?? ''),
          amount_text: (i.amountText as string) ?? (i.amount_text as string) ?? null,
          amount_value:
            i.amountValue == null && i.amount_value == null
              ? null
              : Number(i.amountValue ?? i.amount_value),
          amount_unit: (i.amountUnit as string) ?? (i.amount_unit as string) ?? null,
          is_primary:
            i.isPrimary == null && i.is_primary == null
              ? null
              : Boolean(i.isPrimary ?? i.is_primary),
        })),
      } satisfies OfflineCard;
    })
    .filter((r) => r.product_id && r.name);
}

async function restGetAll(
  baseUrl: string,
  key: string,
  pathAndQuery: string,
): Promise<Array<Record<string, unknown>>> {
  const pageSize = 1000;
  const rows: Array<Record<string, unknown>> = [];
  let from = 0;
  const root = baseUrl.replace(/\/$/, '');
  for (;;) {
    const sep = pathAndQuery.includes('?') ? '&' : '?';
    const url = `${root}/rest/v1/${pathAndQuery}${sep}offset=${from}&limit=${pageSize}`;
    const res = await fetch(url, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) {
      throw new Error(`GET ${pathAndQuery} → ${res.status} ${await res.text()}`);
    }
    const batch = (await res.json()) as Array<Record<string, unknown>>;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function fromDb(limit: number | null): Promise<OfflineCard[]> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required for --from-db');
  }

  let products = await restGetAll(
    url,
    key,
    'products?select=id,name,brand_name,manufacturer_name,barcode,report_no,' +
      'daily_dose_text,how_to_take_text,timing_text,min_interval_hours,form,' +
      'image_url,data_completeness,name_original,translation_status' +
      '&is_active=eq.true&is_searchable=eq.true&order=name.asc',
  );
  if (limit != null) products = products.slice(0, limit);

  const claims = await restGetAll(
    url,
    key,
    'product_claims?select=product_id,claim_text,claim_code,source_system',
  );
  const pi = await restGetAll(
    url,
    key,
    'product_ingredients?select=product_id,ingredient_id,amount_text,amount_value,amount_unit,is_primary',
  );
  const ingredients = await restGetAll(url, key, 'ingredients?select=id,name');

  const ingName = new Map<string, string>();
  for (const i of ingredients) {
    ingName.set(String(i.id), String(i.name ?? ''));
  }

  const claimsByPid = new Map<string, OfflineClaim[]>();
  for (const c of claims) {
    const pid = String(c.product_id);
    const list = claimsByPid.get(pid) ?? [];
    list.push({
      claim_text: String(c.claim_text ?? ''),
      claim_code: (c.claim_code as string) ?? null,
      source_system: (c.source_system as string) ?? null,
    });
    claimsByPid.set(pid, list);
  }

  const ingsByPid = new Map<string, OfflineIngredient[]>();
  for (const row of pi) {
    const pid = String(row.product_id);
    const list = ingsByPid.get(pid) ?? [];
    list.push({
      name: ingName.get(String(row.ingredient_id)) ?? '',
      amount_text: (row.amount_text as string) ?? null,
      amount_value:
        row.amount_value == null ? null : Number(row.amount_value),
      amount_unit: (row.amount_unit as string) ?? null,
      is_primary: row.is_primary == null ? null : Boolean(row.is_primary),
    });
    ingsByPid.set(pid, list);
  }

  return products.map((p) => {
    const id = String(p.id);
    return {
      product_id: id,
      name: String(p.name ?? ''),
      brand_name: (p.brand_name as string) ?? null,
      manufacturer_name: (p.manufacturer_name as string) ?? null,
      barcode: digits((p.barcode as string) ?? null),
      report_no: (p.report_no as string) ?? null,
      daily_dose_text: (p.daily_dose_text as string) ?? null,
      how_to_take_text: (p.how_to_take_text as string) ?? null,
      timing_text: (p.timing_text as string) ?? null,
      min_interval_hours:
        p.min_interval_hours == null ? null : Number(p.min_interval_hours),
      form: (p.form as string) ?? null,
      image_url: (p.image_url as string) ?? null,
      data_completeness:
        p.data_completeness == null ? null : Number(p.data_completeness),
      name_original: (p.name_original as string) ?? null,
      translation_status: (p.translation_status as string) ?? null,
      claims: claimsByPid.get(id) ?? [],
      ingredients: ingsByPid.get(id) ?? [],
    };
  });
}

function writeBundle(path: string, bundle: Bundle): void {
  mkdirSync(dirname(path), { recursive: true });
  // Pretty not required; compact is fine even for large dumps
  const text = JSON.stringify(bundle);
  writeFileSync(path, text, 'utf8');
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 12);
  const kb = (text.length / 1024).toFixed(1);
  console.log(
    `wrote ${path}\n  policy=${bundle.policy} products=${bundle.count} ` +
      `barcodes=${Object.keys(bundle.byBarcode).length} ` +
      `reportNos=${Object.keys(bundle.byReportNo).length} ` +
      `size=${kb}KB sha256prefix=${hash}`,
  );
}

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));
  const rows = cli.fromDb ? await fromDb(cli.limit) : fromFixtures(cli.limit);
  const source = cli.fromDb ? 'export-from-db-full' : 'export-from-fixtures-full';
  const bundle = buildBundle(rows, source);
  writeBundle(cli.out, bundle);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
