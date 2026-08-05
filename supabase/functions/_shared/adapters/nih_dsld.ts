/**
 * NIH DSLD (Dietary Supplement Label Database) client helpers for Edge.
 * @see .claude/skills/nih-dsld-api/SKILL.md
 */

const DSLD_BASE =
  (typeof Deno !== "undefined" && Deno.env.get("DSLD_BASE_URL")) ||
  "https://api.ods.od.nih.gov/dsld";
const DSLD_UA =
  (typeof Deno !== "undefined" && Deno.env.get("DSLD_USER_AGENT")) ||
  "VitaGuard/0.1 (catalog-resolve; nih-dsld)";

export type DsldLabel = Record<string, unknown>;

export function digitsOnly(s: string | null | undefined): string {
  if (s == null) return "";
  return String(s).replace(/\D/g, "");
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

async function dsldGet(
  path: string,
  params?: Record<string, string | number>,
): Promise<unknown> {
  const url = new URL(path.startsWith("http") ? path : `${DSLD_BASE}${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "User-Agent": DSLD_UA,
    },
  });
  if (!res.ok) {
    throw new Error(`dsld_http_${res.status}`);
  }
  return await res.json();
}

export async function dsldSearch(
  q: string,
  opts?: { size?: number; status?: number },
): Promise<Array<{ id: string; source: Record<string, unknown> }>> {
  const data = (await dsldGet("/v9/search-filter", {
    q,
    size: opts?.size ?? 8,
    status: opts?.status ?? 2,
  })) as { hits?: Array<{ _id?: string; _source?: Record<string, unknown> }> };
  const out: Array<{ id: string; source: Record<string, unknown> }> = [];
  for (const h of data.hits ?? []) {
    if (h._id) out.push({ id: String(h._id), source: h._source ?? {} });
  }
  return out;
}

export async function dsldGetLabel(id: string): Promise<DsldLabel> {
  return (await dsldGet(`/v9/label/${encodeURIComponent(id)}`)) as DsldLabel;
}

function upcMatches(labelUpc: unknown, barcode: string): boolean {
  const a = digitsOnly(String(labelUpc ?? ""));
  const b = digitsOnly(barcode);
  if (a.length < 8 || b.length < 8) return false;
  if (a === b) return true;
  // UPC-A ↔ EAN-13 leading zero
  if (a === `0${b}` || b === `0${a}`) return true;
  const as = a.replace(/^0+/, "");
  const bs = b.replace(/^0+/, "");
  return as.length >= 8 && as === bs;
}

/** Latin-ish product title for DSLD English index (drop Hangul from KO display names). */
function latinProductHint(name: string | null | undefined): string | null {
  if (!name) return null;
  // Keep letters, digits, apostrophe, spaces, hyphens
  const latin = name
    .replace(/[^\u0000-\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return latin.length >= 3 ? latin : null;
}

function brandSearchTokens(brand: string | null | undefined): string[] {
  if (!brand) return [];
  const b = brand.trim();
  const out = [b];
  // "NOW Foods" → also "NOW"
  const first = b.split(/\s+/)[0];
  if (first && first.length >= 2 && first.toLowerCase() !== b.toLowerCase()) {
    out.push(first);
  }
  return out;
}

/** Find label whose upcSku digits match barcode; optional name/brand search. */
export async function findDsldLabelByBarcode(
  barcode: string,
  hints?: { name?: string | null; brand?: string | null },
): Promise<DsldLabel | null> {
  if (Deno.env.get("FF_NIH_DSLD") === "false") return null;

  const target = digitsOnly(barcode);
  if (target.length < 8) return null;

  const nameRaw = hints?.name?.trim() ?? "";
  const name = latinProductHint(nameRaw) ?? latinProductHint(hints?.name) ?? "";
  const brands = brandSearchTokens(hints?.brand);

  // Query order: product-focused first (UPC digit search rarely works)
  const queries: string[] = [];
  if (name) {
    queries.push(`"${name}"`);
    queries.push(name);
    for (const b of brands) {
      queries.push(`${b} ${name}`);
    }
  }
  for (const b of brands) {
    if (name) queries.push(`${b} ${name.split(/\s+/).slice(-2).join(" ")}`);
  }
  queries.push(target);

  // Dedupe preserve order
  const uniq: string[] = [];
  const qseen = new Set<string>();
  for (const q of queries) {
    const k = q.toLowerCase();
    if (!q || qseen.has(k)) continue;
    qseen.add(k);
    uniq.push(q);
  }

  const seen = new Set<string>();
  let labelsChecked = 0;
  const MAX_LABELS = 12;

  for (const q of uniq) {
    if (labelsChecked >= MAX_LABELS) break;
    let hits: Array<{ id: string; source: Record<string, unknown> }>;
    try {
      hits = await dsldSearch(q, { size: 6, status: 2 });
    } catch (e) {
      console.error("dsld search", q, e);
      continue;
    }
    for (const h of hits) {
      if (seen.has(h.id) || labelsChecked >= MAX_LABELS) continue;
      seen.add(h.id);
      labelsChecked++;
      try {
        const label = await dsldGetLabel(h.id);
        if (upcMatches(label.upcSku, target)) {
          console.log("dsld upc match", h.id, q);
          return label;
        }
      } catch (e) {
        console.error("dsld label", h.id, e);
      }
    }
  }
  console.log("dsld no upc match", { target, queries: uniq.slice(0, 5), labelsChecked });
  return null;
}

export type DsldMappedProduct = {
  name: string;
  brand_name: string | null;
  manufacturer_name: string | null;
  barcode: string;
  category: string | null;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  form: string | null;
  image_url: string | null;
  ingredients: Array<{
    name: string;
    amount_text?: string | null;
    is_primary?: boolean;
  }>;
  info_claims: Array<{ claim_text: string; claim_code: string }>;
  external_key: string;
  raw_payload: Record<string, unknown>;
  data_completeness: number;
  off_market: boolean;
};

function mapForm(physicalState: unknown): string | null {
  const desc = str(
    (physicalState as { langualCodeDescription?: string } | null)
      ?.langualCodeDescription,
  );
  if (!desc) return null;
  const d = desc.toLowerCase();
  if (d.includes("softgel") || d.includes("soft gel")) return "softgel";
  if (d.includes("capsule")) return "capsule";
  if (d.includes("tablet") || d.includes("pill")) return "tablet";
  if (d.includes("powder")) return "powder";
  if (d.includes("liquid") || d.includes("gummy")) {
    return d.includes("gummy") ? "gummy" : "liquid";
  }
  return null;
}

function extractSuggestedUse(statements: unknown): string | null {
  if (!Array.isArray(statements)) return null;
  for (const s of statements) {
    if (!s || typeof s !== "object") continue;
    const t = str((s as { type?: string }).type) ?? "";
    const notes = str((s as { notes?: string }).notes);
    if (
      notes &&
      /suggested|recommended|usage|direction/i.test(t)
    ) {
      return notes;
    }
  }
  return null;
}

function mapServingDose(servingSizes: unknown): string | null {
  if (!Array.isArray(servingSizes) || !servingSizes[0]) return null;
  const s = servingSizes[0] as Record<string, unknown>;
  const q = s.minQuantity ?? s.maxQuantity;
  const unit = str(s.unit) ?? "";
  const daily = s.minDailyServings ?? s.maxDailyServings;
  if (q == null) return null;
  if (daily != null && Number(daily) > 1) {
    return `1회 ${q}${unit}, 1일 ${daily}회`;
  }
  return `1회 ${q}${unit}`;
}

/** Map full DSLD label → catalog upsert fields (EN; L1 localizes later). */
export function mapDsldLabelToProduct(
  label: DsldLabel,
  scannedBarcode: string,
): DsldMappedProduct {
  const id = str(label.id) ?? "unknown";
  const fullName = str(label.fullName) ?? `DSLD ${id}`;
  const brand = str(label.brandName);
  const category = str(
    (label.productType as { langualCodeDescription?: string } | undefined)
      ?.langualCodeDescription,
  );
  const form = mapForm(label.physicalState);
  const suggested = extractSuggestedUse(label.statements);
  const servingDose = mapServingDose(label.servingSizes);
  const net = Array.isArray(label.netContents) && label.netContents[0]
    ? str((label.netContents[0] as { display?: string }).display)
    : null;

  const daily_dose_text = [servingDose, net].filter(Boolean).join(" · ") || null;
  const how_to_take_text = suggested;

  const ingredients: DsldMappedProduct["ingredients"] = [];
  const rows = Array.isArray(label.ingredientRows) ? label.ingredientRows : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const name = str(r.name);
    if (!name) continue;
    // Skip pure energy rows as primary actives display noise optional
    if (/^calories$/i.test(name)) continue;
    let amount_text: string | null = str(r.notes);
    const qty = Array.isArray(r.quantity) ? r.quantity[0] as Record<string, unknown> : null;
    if (qty && qty.quantity != null) {
      amount_text = `${qty.quantity}${str(qty.unit) ?? ""}`.trim();
    }
    ingredients.push({
      name,
      amount_text,
      is_primary: ingredients.length === 0,
    });
  }

  const info_claims: DsldMappedProduct["info_claims"] = [];
  if (category) {
    info_claims.push({
      claim_code: "product_type",
      claim_text:
        `제품 유형(NIH DSLD): ${category}` +
        (form ? ` · ${form}` : "") +
        " · 미국 식이보충제 라벨 참고 (식약처 기능성 표시 아님)",
    });
  }
  // Structure/function langual claims — label as US reference only
  if (Array.isArray(label.claims)) {
    const types = label.claims
      .map((c) =>
        str(
          (c as { langualCodeDescription?: string })?.langualCodeDescription,
        ),
      )
      .filter(Boolean);
    if (types.some((t) => /structure\/function/i.test(t ?? ""))) {
      info_claims.push({
        claim_code: "structure_function_edu",
        claim_text:
          "미국 라벨에 Structure/Function 관련 표시 분류가 있습니다. " +
          "이는 FDA DSHEA 체계의 라벨 분류이며 한국 식약처 기능성 표시와 다릅니다. " +
          "질병 치료·예방을 의미하지 않습니다.",
      });
    }
  }

  const offMarket = label.offMarket === 1 || label.offMarket === true;
  let score = 40;
  if (brand) score += 15;
  if (daily_dose_text) score += 15;
  if (how_to_take_text) score += 15;
  if (ingredients.length) score += 15;
  if (form) score += 5;
  if (offMarket) score = Math.max(35, score - 10);

  const thumb = str(label.thumbnail);

  return {
    name: brand ? `${brand} ${fullName}` : fullName,
    brand_name: brand,
    manufacturer_name: brand,
    barcode: digitsOnly(scannedBarcode) || digitsOnly(String(label.upcSku ?? "")),
    category,
    daily_dose_text,
    how_to_take_text,
    form,
    image_url: thumb,
    ingredients: ingredients.slice(0, 30),
    info_claims,
    external_key: `dsld:${id}`,
    raw_payload: {
      id,
      fullName,
      brandName: brand,
      upcSku: label.upcSku,
      offMarket: label.offMarket,
      productType: label.productType,
      physicalState: label.physicalState,
    },
    data_completeness: Math.min(95, score),
    off_market: offMarket,
  };
}
