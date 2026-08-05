#!/usr/bin/env npx tsx
/**
 * Backfill Korean localization (L2 LLM) for products with
 * translation_status in (pending, partial).
 *
 * Requires:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   CATALOG_LLM_API_KEY (or OPENAI_API_KEY / OPENROUTER_API_KEY / XAI_API_KEY)
 * Optional:
 *   CATALOG_LLM_BASE_URL (default https://api.openai.com/v1)
 *   CATALOG_LLM_MODEL (default gpt-4o-mini)
 *   --limit N  --dry-run  --status pending,partial
 *
 * @see docs/design-catalog-ko-localization.md
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// Import shared L2 helpers (Deno/Node dual env)
import {
  llmLocalizeFields,
  mergeLlmLocalization,
  needsLlmLocalize,
  readLlmConfigFromEnv,
} from '../supabase/functions/_shared/i18n/llm_localize.ts';
import type { LocalizeFieldsResult } from '../supabase/functions/_shared/i18n/localize_product.ts';

type Cli = {
  dryRun: boolean;
  limit: number;
  statuses: string[];
};

function parseArgs(argv: string[]): Cli {
  const cli: Cli = {
    dryRun: false,
    limit: 50,
    statuses: ['pending', 'partial'],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') cli.dryRun = true;
    else if (a === '--limit') cli.limit = Number.parseInt(argv[++i] ?? '50', 10) || 50;
    else if (a === '--status') {
      cli.statuses = (argv[++i] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === '--help' || a === '-h') {
      console.log(`localize-catalog.ts

  --dry-run         Print planned updates only
  --limit N         Max rows (default 50)
  --status a,b      translation_status filter (default pending,partial)
`);
      process.exit(0);
    }
  }
  return cli;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Need SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  const llmCfg = readLlmConfigFromEnv(20000);
  if (!llmCfg) {
    console.error(
      'Need CATALOG_LLM_API_KEY (or OPENAI_API_KEY / OPENROUTER_API_KEY / XAI_API_KEY).\n' +
        'Optional: CATALOG_LLM_BASE_URL, CATALOG_LLM_MODEL',
    );
    process.exit(1);
  }

  console.log(
    `llm model=${llmCfg.model} base=${llmCfg.baseUrl} statuses=${cli.statuses.join(',')} limit=${cli.limit} dryRun=${cli.dryRun}`,
  );

  const statusFilter = cli.statuses.map((s) => `"${s}"`).join(',');
  const listUrl =
    `${url.replace(/\/$/, '')}/rest/v1/products` +
    `?select=id,name,name_original,brand_name,manufacturer_name,daily_dose_text,how_to_take_text,timing_text,form,translation_status,translation_method` +
    `&translation_status=in.(${statusFilter})` +
    `&is_active=eq.true` +
    `&order=updated_at.asc` +
    `&limit=${cli.limit}`;

  const listRes = await fetch(listUrl, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  if (!listRes.ok) {
    console.error('list failed', listRes.status, await listRes.text());
    process.exit(1);
  }
  const rows = (await listRes.json()) as Array<Record<string, unknown>>;
  console.log(`candidates=${rows.length}`);

  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (const row of rows) {
    const id = String(row.id);
    const status = String(row.translation_status ?? '');
    if (!needsLlmLocalize(status)) {
      skip++;
      continue;
    }
    const nameOriginal =
      (row.name_original as string) || (row.name as string) || '';
    const base: LocalizeFieldsResult = {
      name: String(row.name ?? ''),
      name_original: (row.name_original as string) ?? nameOriginal,
      brand_name: (row.brand_name as string) ?? null,
      manufacturer_name: (row.manufacturer_name as string) ?? null,
      daily_dose_text: (row.daily_dose_text as string) ?? null,
      how_to_take_text: (row.how_to_take_text as string) ?? null,
      timing_text: (row.timing_text as string) ?? null,
      form: (row.form as string) ?? null,
      attribution_claim: null,
      source_locale: 'en',
      display_locale: 'ko',
      translation_method: (row.translation_method as LocalizeFieldsResult['translation_method']) ??
        'none',
      translation_status: status as LocalizeFieldsResult['translation_status'],
      translated_at: null,
    };

    const llm = await llmLocalizeFields(
      {
        name: base.name,
        name_original: nameOriginal,
        brand_name: base.brand_name,
        daily_dose_text: base.daily_dose_text,
        how_to_take_text: base.how_to_take_text,
        timing_text: base.timing_text,
        form: base.form,
      },
      llmCfg,
    );
    if (!llm) {
      console.warn(`fail id=${id} name=${nameOriginal.slice(0, 40)}`);
      fail++;
      continue;
    }
    const merged = mergeLlmLocalization(base, llm);
    console.log(
      `${cli.dryRun ? 'dry' : 'upd'} ${id}\n  en: ${nameOriginal}\n  ko: ${merged.name}`,
    );
    if (cli.dryRun) {
      ok++;
      continue;
    }
    const patchUrl = `${url.replace(/\/$/, '')}/rest/v1/products?id=eq.${id}`;
    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        name: merged.name,
        name_original: merged.name_original,
        daily_dose_text: merged.daily_dose_text,
        how_to_take_text: merged.how_to_take_text,
        timing_text: merged.timing_text,
        translation_method: merged.translation_method,
        translation_status: merged.translation_status,
        translated_at: merged.translated_at,
        display_locale: 'ko',
        updated_at: new Date().toISOString(),
      }),
    });
    if (!patchRes.ok) {
      console.error('patch failed', id, patchRes.status, await patchRes.text());
      fail++;
    } else {
      ok++;
    }
  }

  console.log(`done ok=${ok} skip=${skip} fail=${fail} root=${ROOT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
