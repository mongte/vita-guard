/**
 * catalog-resolve — barcode miss fill for Expo cascade step 3.
 *
 * Order:
 *   1) products by barcode (race; thin rows re-fetch)
 *   2) MFDS C005 (+ optional C003)
 *   3) Open Food Facts (barcode exact)
 *   4) NIH DSLD (label depth; OFF name/brand → UPC match) — synergy with OFF
 *   5) not found
 *
 * Auth: verify_jwt=false; apikey required. Service role for DB writes.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import {
  localizeProductFields,
  type LocalizeFieldsResult,
  type TranslationMethod,
  type TranslationStatus,
} from "../_shared/i18n/localize_product.ts";
import {
  isLlmLocalizeEnabled,
  llmLocalizeFields,
  mergeLlmLocalization,
  needsLlmLocalize,
  readLlmConfigFromEnv,
} from "../_shared/i18n/llm_localize.ts";
import {
  buildIngredientEduClaims,
  inferPrimaryIngredientsFromText,
} from "../_shared/i18n/ingredient-profiles-ko.ts";
import {
  findDsldLabelByBarcode,
  mapDsldLabelToProduct,
} from "../_shared/adapters/nih_dsld.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const OFF_UA = "VitaGuard/0.1 (catalog-resolve; vita-guard@local)";
const OFF_FIELDS = [
  "code",
  "product_name",
  "product_name_en",
  "product_name_ko",
  "generic_name",
  "generic_name_ko",
  "brands",
  "quantity",
  "serving_size",
  "ingredients_text",
  "ingredients_text_ko",
  "ingredients",
  "categories",
  "categories_tags",
  "labels_tags",
  "image_url",
  "image_front_url",
  "countries",
  "last_modified_t",
  "lang",
  "languages_codes",
].join(",");

/** Completeness threshold below which we re-fetch external APIs on db hit. */
const THIN_COMPLETENESS = 60;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalizeBarcode(input: string | null | undefined): string | undefined {
  if (input == null) return undefined;
  const digits = String(input).replace(/\D/g, "");
  return digits.length > 0 ? digits : undefined;
}

/** UPC-A (12) ↔ EAN-13 (0+UPC) variants for exact match. */
function barcodeVariants(b: string): string[] {
  const out = new Set<string>([b]);
  if (b.length === 12) out.add(`0${b}`);
  if (b.length === 13 && b.startsWith("0")) out.add(b.slice(1));
  return [...out];
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

function firstBrand(brands: string | null): string | null {
  if (!brands) return null;
  return brands.split(",")[0]?.trim() || brands.trim() || null;
}

function extractRows(
  json: Record<string, unknown>,
  service: string,
): Record<string, unknown>[] {
  const block = json[service] as Record<string, unknown> | undefined;
  if (!block) return [];
  const total = block.total_count ?? block.totalCount;
  if (total === "0" || total === 0) return [];
  const row = block.row;
  if (!row) return [];
  return Array.isArray(row)
    ? (row as Record<string, unknown>[])
    : [row as Record<string, unknown>];
}

async function resolveMfdsKey(
  sb: ReturnType<typeof createClient>,
): Promise<string> {
  const fromEnv =
    Deno.env.get("FOODSAFETYKOREA_KEY") ??
    Deno.env.get("FOODSAFETY_API_KEY") ??
    Deno.env.get("OPENAPI_FOODSAFETYKOREA_KEY") ??
    "";
  if (fromEnv) return fromEnv;
  const { data, error } = await sb.rpc("get_catalog_openapi_key");
  if (!error && data) return String(data);
  return "";
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type ProductRow = {
  id: string;
  name: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  barcode: string | null;
  report_no: string | null;
};

function toMatch(row: ProductRow) {
  return {
    product_id: row.id,
    name: row.name,
    brand_name: row.brand_name,
    manufacturer_name: row.manufacturer_name,
    barcode: row.barcode,
    report_no: row.report_no,
    match_method: "barcode",
    score: 1,
  };
}

type IngredientIn = {
  name: string;
  amount_text?: string | null;
  is_primary?: boolean;
};

type UpsertInput = {
  barcode: string;
  name: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  report_no: string | null;
  category?: string | null;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  timing_text?: string | null;
  form: string | null;
  image_url: string | null;
  data_completeness: number;
  content_hash: string;
  source_system: "barcode_map" | "open_food_facts" | "nih_dsld";
  external_key: string;
  raw_payload: Record<string, unknown>;
  attribution_claim?: string | null;
  /** Non-MFDS info cards (product_type / ingredient_edu). Not functional claims. */
  info_claims?: Array<{ claim_text: string; claim_code: string }>;
  ingredients?: IngredientIn[];
  /** OFF L0 Korean name when present. */
  name_ko_from_source?: string | null;
  name_original?: string | null;
  source_locale?: string | null;
  display_locale?: string;
  translation_method?: TranslationMethod | null;
  translation_status?: TranslationStatus;
  translated_at?: string | null;
};

function computeOffCompleteness(input: {
  name: string;
  brand_name: string | null;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  form: string | null;
  image_url: string | null;
  category?: string | null;
  ingredients?: IngredientIn[];
}): number {
  let score = 25; // has name
  if (input.brand_name) score += 15;
  if (input.daily_dose_text) score += 15;
  if (input.how_to_take_text) score += 10;
  if (input.form) score += 5;
  if (input.image_url) score += 10;
  if (input.category) score += 10;
  if (input.ingredients && input.ingredients.length > 0) score += 10;
  return Math.min(100, score);
}

/** Infer brand from sparse OFF titles; ingredient edu from shared profiles. */
function enrichFromProductName(name: string): {
  brand: string | null;
  ingredients: IngredientIn[];
  info_claims: Array<{ claim_text: string; claim_code: string }>;
  name_ko: string | null;
} {
  const lower = name.toLowerCase();
  let brand: string | null = null;
  if (/\bnow\b/i.test(name) || lower.startsWith("now ")) {
    brand = "NOW Foods";
  } else if (/nature\s*made/i.test(name)) {
    brand = "Nature Made";
  } else if (/california\s*gold/i.test(name)) {
    brand = "California Gold Nutrition";
  } else if (/\bsolgar\b/i.test(name)) {
    brand = "Solgar";
  } else if (/\bdoctor'?s?\s*best\b/i.test(name)) {
    brand = "Doctor's Best";
  }

  const inferredIngs = inferPrimaryIngredientsFromText(name);
  const ingredients: IngredientIn[] = inferredIngs.map((i) => ({
    name: i.name,
    is_primary: i.is_primary,
  }));

  const info_claims = buildIngredientEduClaims({
    productName: name,
    ingredientNames: ingredients.map((i) => i.name),
  });

  let name_ko: string | null = null;
  if (ingredients[0] && brand) {
    name_ko = `${brand} ${ingredients[0].name}`;
  } else if (ingredients[0]) {
    name_ko = `${ingredients[0].name} 보충제`;
  }

  return { brand, ingredients, info_claims, name_ko };
}

function parseIngredientsText(text: string | null): IngredientIn[] {
  if (!text) return [];
  // Split common ingredient list separators
  const parts = text
    .split(/,|;|\n|\//)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 80);
  return parts.slice(0, 20).map((name, i) => ({
    name,
    is_primary: i === 0,
  }));
}

async function upsertProduct(
  sb: ReturnType<typeof createClient>,
  input: UpsertInput,
): Promise<{ row: ProductRow; created: boolean } | { error: string }> {
  const id = crypto.randomUUID();
  const base = {
    id,
    name: input.name,
    brand_name: input.brand_name,
    manufacturer_name: input.manufacturer_name,
    barcode: input.barcode,
    report_no: input.report_no,
    category: input.category ?? null,
    daily_dose_text: input.daily_dose_text,
    how_to_take_text: input.how_to_take_text,
    timing_text: input.timing_text ?? null,
    form: input.form,
    image_url: input.image_url,
    is_active: true,
    is_searchable: true,
    data_completeness: input.data_completeness,
    content_hash: input.content_hash,
    last_synced_at: new Date().toISOString(),
    name_original: input.name_original ?? null,
    source_locale: input.source_locale ?? null,
    display_locale: input.display_locale ?? "ko",
    translation_method: input.translation_method ?? null,
    translation_status: input.translation_status ?? "native",
    translated_at: input.translated_at ?? null,
  };

  let productId = id;
  let created = true;

  const { error: insErr } = await sb.from("products").insert(base);
  if (insErr) {
    const { data: updated, error: updErr } = await sb
      .from("products")
      .update({
        name: base.name,
        brand_name: base.brand_name,
        manufacturer_name: base.manufacturer_name,
        report_no: base.report_no,
        category: base.category,
        daily_dose_text: base.daily_dose_text,
        how_to_take_text: base.how_to_take_text,
        timing_text: base.timing_text,
        form: base.form,
        image_url: base.image_url,
        is_active: true,
        is_searchable: true,
        data_completeness: base.data_completeness,
        content_hash: base.content_hash,
        last_synced_at: base.last_synced_at,
        name_original: base.name_original,
        source_locale: base.source_locale,
        display_locale: base.display_locale,
        translation_method: base.translation_method,
        translation_status: base.translation_status,
        translated_at: base.translated_at,
        updated_at: new Date().toISOString(),
      })
      .eq("barcode", input.barcode)
      .select("id, name, brand_name, manufacturer_name, barcode, report_no")
      .maybeSingle();
    if (updErr || !updated) {
      console.error("upsert failed", insErr, updErr);
      return { error: "db_upsert_failed" };
    }
    productId = updated.id;
    created = false;
    await linkSource(sb, productId, input);
    if (input.attribution_claim) {
      await ensureAttributionClaim(sb, productId, input);
    }
    await ensureInfoClaims(sb, productId, input);
    await ensureIngredients(sb, productId, input.ingredients ?? []);
    return { row: updated as ProductRow, created };
  }

  await linkSource(sb, productId, input);
  if (input.attribution_claim) {
    await ensureAttributionClaim(sb, productId, input);
  }
  await ensureInfoClaims(sb, productId, input);
  await ensureIngredients(sb, productId, input.ingredients ?? []);
  return {
    row: {
      id: productId,
      name: base.name,
      brand_name: base.brand_name,
      manufacturer_name: base.manufacturer_name,
      barcode: base.barcode,
      report_no: base.report_no,
    },
    created,
  };
}

function applyLoc(input: UpsertInput, loc: LocalizeFieldsResult): UpsertInput {
  return {
    ...input,
    name: loc.name,
    name_original: loc.name_original,
    brand_name: loc.brand_name ?? input.brand_name,
    manufacturer_name: loc.manufacturer_name ?? input.manufacturer_name,
    daily_dose_text: loc.daily_dose_text,
    how_to_take_text: loc.how_to_take_text,
    timing_text: loc.timing_text,
    form: loc.form,
    attribution_claim: loc.attribution_claim ?? input.attribution_claim,
    source_locale: loc.source_locale,
    display_locale: loc.display_locale,
    translation_method: loc.translation_method,
    translation_status: loc.translation_status,
    translated_at: loc.translated_at,
    // Prefer L1-localized ingredient names when present
    ingredients: loc.ingredients?.length
      ? loc.ingredients.map((i, idx) => ({
          name: i.name,
          amount_text: i.amount_text,
          is_primary: input.ingredients?.[idx]?.is_primary ?? idx === 0,
        }))
      : input.ingredients,
  };
}

/**
 * L0/L1 always; L2 LLM when pending/partial and key configured.
 * content_hash stays on source fields (T7). Fail-open on LLM errors.
 */
async function withLocalization(input: UpsertInput): Promise<UpsertInput> {
  let loc = localizeProductFields({
    sourceSystem: input.source_system,
    name: input.name,
    nameKoFromSource: input.name_ko_from_source,
    brand_name: input.brand_name,
    manufacturer_name: input.manufacturer_name,
    daily_dose_text: input.daily_dose_text,
    how_to_take_text: input.how_to_take_text,
    timing_text: input.timing_text,
    form: input.form,
    ingredients: input.ingredients,
  });

  if (
    isLlmLocalizeEnabled() &&
    needsLlmLocalize(loc.translation_status) &&
    input.source_system === "open_food_facts"
  ) {
    const cfg = readLlmConfigFromEnv(2500);
    if (cfg) {
      const llm = await llmLocalizeFields(
        {
          name: loc.name,
          name_original: loc.name_original,
          brand_name: loc.brand_name,
          daily_dose_text: loc.daily_dose_text,
          how_to_take_text: loc.how_to_take_text,
          timing_text: loc.timing_text,
          form: loc.form,
          ingredients: loc.ingredients,
        },
        cfg,
      );
      if (llm) {
        loc = mergeLlmLocalization(loc, llm);
      }
    }
  }

  return applyLoc(input, loc);
}

async function linkSource(
  sb: ReturnType<typeof createClient>,
  productId: string,
  input: UpsertInput,
): Promise<void> {
  const { error } = await sb.from("product_source_links").upsert(
    {
      product_id: productId,
      source_system: input.source_system,
      external_key: input.external_key,
      raw_payload: input.raw_payload,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "source_system,external_key" },
  );
  if (error) console.error("product_source_links", error);
}

async function ensureAttributionClaim(
  sb: ReturnType<typeof createClient>,
  productId: string,
  input: UpsertInput,
): Promise<void> {
  if (!input.attribution_claim) return;
  const { data: existing } = await sb
    .from("product_claims")
    .select("id")
    .eq("product_id", productId)
    .eq("claim_code", "attribution")
    .eq("source_system", input.source_system)
    .limit(1)
    .maybeSingle();
  if (existing) return;
  const { error } = await sb.from("product_claims").insert({
    product_id: productId,
    claim_text: input.attribution_claim,
    claim_code: "attribution",
    source_system: input.source_system,
  });
  if (error) console.error("product_claims attribution", error);
}

async function ensureInfoClaims(
  sb: ReturnType<typeof createClient>,
  productId: string,
  input: UpsertInput,
): Promise<void> {
  const claims = input.info_claims ?? [];
  if (!claims.length) return;

  // Replace product_type + ingredient_edu set (keep attribution / MFDS claims)
  const { error: delErr } = await sb
    .from("product_claims")
    .delete()
    .eq("product_id", productId)
    .in("claim_code", ["product_type", "ingredient_edu"]);
  if (delErr) console.error("product_claims info delete", delErr);

  const rows = claims.map((c) => ({
    product_id: productId,
    claim_text: c.claim_text,
    claim_code: c.claim_code,
    source_system: input.source_system,
  }));
  const { error } = await sb.from("product_claims").insert(rows);
  if (error) console.error("product_claims info insert", error);
}

async function ensureIngredients(
  sb: ReturnType<typeof createClient>,
  productId: string,
  ingredients: IngredientIn[],
): Promise<void> {
  if (!ingredients.length) return;
  for (const ing of ingredients) {
    const name = ing.name.trim();
    if (!name) continue;
    const { data: existingIng, error: findErr } = await sb
      .from("ingredients")
      .select("id")
      .eq("name_normalized", name.toLowerCase())
      .maybeSingle();
    if (findErr) {
      console.error("ingredients find", findErr);
      continue;
    }
    let ingredientId = existingIng?.id as string | undefined;
    if (!ingredientId) {
      const { data: created, error: creErr } = await sb
        .from("ingredients")
        .insert({ name })
        .select("id")
        .maybeSingle();
      if (creErr || !created) {
        // unique race: re-select
        const { data: again } = await sb
          .from("ingredients")
          .select("id")
          .eq("name_normalized", name.toLowerCase())
          .maybeSingle();
        ingredientId = again?.id;
        if (!ingredientId) {
          console.error("ingredients insert", creErr);
          continue;
        }
      } else {
        ingredientId = created.id;
      }
    }
    const { error: linkErr } = await sb.from("product_ingredients").upsert(
      {
        product_id: productId,
        ingredient_id: ingredientId,
        amount_text: ing.amount_text ?? null,
        is_primary: ing.is_primary ?? false,
      },
      { onConflict: "product_id,ingredient_id" },
    );
    if (linkErr) console.error("product_ingredients", linkErr);
  }
}

async function tryMfdsC005(
  apiKey: string,
  barcode: string,
): Promise<UpsertInput | null> {
  const c005url =
    `https://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(apiKey)}` +
    `/C005/json/1/20/BAR_CD=${encodeURIComponent(barcode)}`;
  const c005res = await fetch(c005url, { headers: { Accept: "application/json" } });
  if (!c005res.ok) throw new Error(`c005_http_${c005res.status}`);
  const c005json = (await c005res.json()) as Record<string, unknown>;
  const c005rows = extractRows(c005json, "C005");
  if (c005rows.length === 0) return null;

  const r = c005rows[0]!;
  const name = str(r.PRDLST_NM) || `제품 ${barcode}`;
  const manufacturerName = str(r.BSSH_NM);
  const reportNo = str(r.PRDLST_REPORT_NO);

  let dailyDoseText: string | null = null;
  let howToTakeText: string | null = null;
  if (reportNo) {
    const c003url =
      `https://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(apiKey)}` +
      `/C003/json/1/5/PRDLST_REPORT_NO=${encodeURIComponent(reportNo)}`;
    const c003res = await fetch(c003url, { headers: { Accept: "application/json" } });
    if (c003res.ok) {
      const c003json = (await c003res.json()) as Record<string, unknown>;
      const c003rows = extractRows(c003json, "C003");
      if (c003rows[0]) {
        dailyDoseText =
          str(c003rows[0].DAY_INTK_CNTNT) ?? str(c003rows[0].INTK_STTEMNT);
        howToTakeText =
          str(c003rows[0].PRIMARY_FNCLTY) ?? str(c003rows[0].INTK_STTEMNT);
      }
    }
  }

  const content_hash = await sha256Hex(
    JSON.stringify({ barcode, reportNo, name, manufacturerName }),
  );
  return await withLocalization({
    barcode,
    name,
    brand_name: manufacturerName,
    manufacturer_name: manufacturerName,
    report_no: reportNo,
    daily_dose_text: dailyDoseText,
    how_to_take_text: howToTakeText,
    form: null,
    image_url: null,
    data_completeness: reportNo ? 70 : 40,
    content_hash,
    source_system: "barcode_map",
    external_key: `c005:${barcode}`,
    raw_payload: r,
  });
}

async function tryOpenFoodFacts(barcode: string): Promise<UpsertInput | null> {
  if (Deno.env.get("FF_OPENFOODFACTS") === "false") return null;

  const codes = [barcode];
  if (barcode.length === 12) codes.push(`0${barcode}`);
  if (barcode.length === 13 && barcode.startsWith("0")) {
    codes.push(barcode.slice(1));
  }

  for (const code of codes) {
    const url =
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json` +
      `?fields=${encodeURIComponent(OFF_FIELDS)}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": OFF_UA,
      },
    });
    if (!res.ok) {
      if (res.status === 404) continue;
      throw new Error(`off_http_${res.status}`);
    }
    const data = (await res.json()) as {
      status?: number;
      code?: string;
      product?: Record<string, unknown>;
    };
    if (data.status !== 1 || !data.product) continue;

    const p = data.product;
    // Source-language name (hash input) — localization applied after.
    const nameEn =
      str(p.product_name) ||
      str(p.product_name_en) ||
      str(p.generic_name) ||
      `Product ${code}`;
    let nameKo = str(p.product_name_ko) || str(p.generic_name_ko);
    const brands = str(p.brands);
    let brand = firstBrand(brands);
    const quantity = str(p.quantity);
    const serving = str(p.serving_size);
    const doseParts = [quantity, serving ? `serving ${serving}` : null].filter(
      Boolean,
    );
    const image = str(p.image_front_url) || str(p.image_url);
    const categories = str(p.categories);
    const ingText = str(p.ingredients_text) || str(p.ingredients_text_ko);
    let ingredients = parseIngredientsText(ingText);

    // Name heuristics + ingredient profile KB (brand / primary ingredient / edu)
    const inferred = enrichFromProductName(nameEn);
    if (!brand && inferred.brand) brand = inferred.brand;
    if (!nameKo && inferred.name_ko) nameKo = inferred.name_ko;
    if (!ingredients.length && inferred.ingredients.length) {
      ingredients = inferred.ingredients;
    }
    // Prefer profile-based edu; merge category as product_type only if none
    let info_claims = buildIngredientEduClaims({
      productName: nameEn,
      ingredientNames: ingredients.map((i) => i.name),
    });
    if (!info_claims.length) {
      info_claims = [...inferred.info_claims];
    }
    if (categories && !info_claims.some((c) => c.claim_code === "product_type")) {
      info_claims.push({
        claim_code: "product_type",
        claim_text: `제품 유형(참고): ${categories}`,
      });
    }

    const canon = normalizeBarcode(str(data.code) || code) || barcode;
    // T7: hash source fields only (not translated display)
    const content_hash = await sha256Hex(
      JSON.stringify({
        code: canon,
        name: nameEn,
        brands,
        quantity,
        ingredients: ingText,
        categories,
        lm: p.last_modified_t,
      }),
    );

    const qtyLower = (quantity ?? "").toLowerCase();
    const form = qtyLower.includes("softgel") || qtyLower.includes("soft gel")
      ? "softgel"
      : qtyLower.includes("capsule")
      ? "capsule"
      : qtyLower.includes("tablet")
      ? "tablet"
      : qtyLower.includes("powder")
      ? "powder"
      : null;

    const draft = {
      barcode: canon,
      name: nameEn,
      name_ko_from_source: nameKo,
      brand_name: brand,
      manufacturer_name: brand,
      report_no: null as string | null,
      category: categories,
      daily_dose_text: doseParts.length ? doseParts.join(" · ") : null,
      how_to_take_text: ingText
        ? "See label / Open Food Facts ingredients"
        : null,
      form,
      image_url: image,
      content_hash,
      source_system: "open_food_facts" as const,
      external_key: `off:${canon}`,
      raw_payload: {
        code: data.code,
        product_name: p.product_name,
        product_name_en: p.product_name_en,
        product_name_ko: p.product_name_ko,
        brands: p.brands,
        quantity: p.quantity,
        categories: p.categories,
        countries: p.countries,
        image_url: image,
        lang: p.lang,
        thin: !ingText && !categories && !brand,
      },
      info_claims,
      ingredients,
    };

    const completeness = computeOffCompleteness({
      name: draft.name,
      brand_name: draft.brand_name,
      daily_dose_text: draft.daily_dose_text,
      how_to_take_text: draft.how_to_take_text,
      form: draft.form,
      image_url: draft.image_url,
      category: draft.category,
      ingredients: draft.ingredients,
    });

    return await withLocalization({
      ...draft,
      data_completeness: completeness,
    });
  }
  return null;
}

/** NIH DSLD enrichment — uses OFF name/brand hints for search, confirms via upcSku digits. */
async function tryNihDsld(
  barcode: string,
  hints?: { name?: string | null; brand?: string | null },
): Promise<UpsertInput | null> {
  const label = await findDsldLabelByBarcode(barcode, hints);
  if (!label) return null;
  const mapped = mapDsldLabelToProduct(label, barcode);

  // Merge ingredient education KB on top of DSLD types
  const edu = buildIngredientEduClaims({
    productName: mapped.name,
    ingredientNames: mapped.ingredients.map((i) => i.name),
  });
  const info_claims = [...mapped.info_claims];
  for (const c of edu) {
    if (
      c.claim_code === "ingredient_edu" ||
      !info_claims.some((x) => x.claim_code === c.claim_code)
    ) {
      info_claims.push(c);
    }
  }

  const content_hash = await sha256Hex(
    JSON.stringify({
      id: mapped.external_key,
      name: mapped.name,
      brand: mapped.brand_name,
      upc: mapped.barcode,
      dose: mapped.daily_dose_text,
      ings: mapped.ingredients.map((i) => i.name),
    }),
  );

  return await withLocalization({
    barcode: mapped.barcode || barcode,
    name: mapped.name,
    brand_name: mapped.brand_name,
    manufacturer_name: mapped.manufacturer_name,
    report_no: null,
    category: mapped.category,
    daily_dose_text: mapped.daily_dose_text,
    how_to_take_text: mapped.how_to_take_text,
    form: mapped.form,
    image_url: mapped.image_url,
    data_completeness: mapped.data_completeness,
    content_hash,
    source_system: "nih_dsld",
    external_key: mapped.external_key,
    raw_payload: mapped.raw_payload,
    attribution_claim:
      "이 기록은 미국 NIH Dietary Supplement Label Database(https://dsld.od.nih.gov/) 라벨 정보를 포함할 수 있습니다 (CC0). 식약처 기능성 표시가 아닙니다.",
    info_claims,
    ingredients: mapped.ingredients,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ found: false, reason: "server_misconfigured" }, 500);
  }

  let body: { barcode?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ found: false, reason: "invalid_json" }, 400);
  }

  const barcode = normalizeBarcode(body.barcode ?? "");
  if (!barcode || barcode.length < 8) {
    return jsonResponse({ found: false, reason: "invalid_barcode" }, 400);
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const variants = barcodeVariants(barcode);
  const { data: existingRows } = await sb
    .from("products")
    .select(
      "id, name, brand_name, manufacturer_name, barcode, report_no, data_completeness",
    )
    .in("barcode", variants)
    .eq("is_active", true)
    .eq("is_searchable", true)
    .limit(1);

  const existing = existingRows?.[0] as
    | (ProductRow & { data_completeness?: number | null })
    | undefined;

  // Rich enough → return immediately. Thin stubs re-enter API path to enrich.
  const isThin =
    existing != null &&
    (existing.data_completeness == null ||
      Number(existing.data_completeness) < THIN_COMPLETENESS ||
      !existing.brand_name);

  if (existing && !isThin) {
    return jsonResponse({
      found: true,
      source: "db_race",
      provider: "db",
      match: toMatch(existing),
    });
  }

  try {
    // 1) MFDS C005 when key present and not hard-disabled
    const mfdsOff = Deno.env.get("FF_LIVE_MFDS_CATALOG") === "false";
    if (!mfdsOff) {
      const apiKey = await resolveMfdsKey(sb);
      if (apiKey) {
        const mfds = await tryMfdsC005(apiKey, barcode);
        if (mfds) {
          const result = await upsertProduct(sb, mfds);
          if ("error" in result) {
            return jsonResponse({ found: false, reason: result.error }, 500);
          }
          return jsonResponse({
            found: true,
            source: "api_live",
            provider: "mfds_c005",
            match: toMatch(result.row),
            re_enriched: Boolean(existing),
          });
        }
      }
    }

    // 2) Open Food Facts (overseas / C005 miss / thin re-enrich)
    let off: UpsertInput | null = null;
    try {
      off = await tryOpenFoodFacts(barcode);
    } catch (e) {
      console.error("off error", e);
    }

    // 3) NIH DSLD — always try for overseas depth when OFF miss OR thin
    //    Uses OFF name/brand as search hints; confirms via upcSku digits.
    const needDsld =
      !off ||
      off.data_completeness < THIN_COMPLETENESS ||
      !(off.ingredients && off.ingredients.length) ||
      !off.daily_dose_text;

    let dsld: UpsertInput | null = null;
    if (needDsld) {
      try {
        dsld = await tryNihDsld(barcode, {
          name: off?.name_original ?? off?.name ?? existing?.name,
          brand: off?.brand_name ?? existing?.brand_name,
        });
      } catch (e) {
        console.error("dsld error", e);
      }
    }

    // Prefer DSLD when it is richer; keep OFF image if DSLD lacks one
    let chosen: UpsertInput | null = null;
    let provider: string | null = null;
    if (dsld && off) {
      const merged: UpsertInput = {
        ...dsld,
        barcode,
        image_url: dsld.image_url || off.image_url,
        // keep both source links: primary nih_dsld, also link OFF
        raw_payload: {
          ...dsld.raw_payload,
          off_external_key: off.external_key,
          merged_from: ["nih_dsld", "open_food_facts"],
        },
        data_completeness: Math.max(
          dsld.data_completeness,
          off.data_completeness,
        ),
      };
      // Ensure OFF source link is also written
      const result = await upsertProduct(sb, merged);
      if ("error" in result) {
        return jsonResponse({ found: false, reason: result.error }, 500);
      }
      await linkSource(sb, result.row.id, {
        ...off,
        barcode,
      });
      return jsonResponse({
        found: true,
        source: "api_live",
        provider: "nih_dsld+open_food_facts",
        match: toMatch(result.row),
        re_enriched: Boolean(existing),
        data_completeness: merged.data_completeness,
      });
    } else if (dsld) {
      chosen = dsld;
      provider = "nih_dsld";
    } else if (off) {
      chosen = off;
      provider = "open_food_facts";
    }

    if (chosen) {
      chosen.barcode = barcode;
      const result = await upsertProduct(sb, chosen);
      if ("error" in result) {
        return jsonResponse({ found: false, reason: result.error }, 500);
      }
      return jsonResponse({
        found: true,
        source: "api_live",
        provider,
        match: toMatch(result.row),
        re_enriched: Boolean(existing),
        data_completeness: chosen.data_completeness,
      });
    }

    // Thin row still better than miss if we already have a name
    if (existing) {
      return jsonResponse({
        found: true,
        source: "db_race",
        provider: "db",
        match: toMatch(existing),
        thin: true,
        reason: "thin_no_enrichment",
      });
    }

    return jsonResponse({
      found: false,
      reason: "api_not_found",
      tried: ["mfds_c005", "open_food_facts", "nih_dsld"],
    });
  } catch (e) {
    console.error("catalog-resolve error", e);
    if (existing) {
      return jsonResponse({
        found: true,
        source: "db_race",
        provider: "db",
        match: toMatch(existing),
        thin: true,
        reason: e instanceof Error ? e.message : "api_error",
      });
    }
    return jsonResponse(
      {
        found: false,
        reason: e instanceof Error ? e.message : "api_error",
      },
      502,
    );
  }
});
