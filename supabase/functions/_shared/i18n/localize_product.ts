/**
 * Catalog display localization (Korea-first).
 * L0: source-locale fields (e.g. OFF product_name_ko)
 * L1: glossary + fixed templates
 * L2: LLM (see llm_localize.ts) — optional, fail-open
 *
 * @see docs/design-catalog-ko-localization.md
 */

import { INGREDIENT_GLOSSARY_KO } from "./ingredient-glossary-ko.ts";

export type TranslationMethod =
  | "native"
  | "source_locale"
  | "glossary"
  | "llm"
  | "manual"
  | "none";

export type TranslationStatus =
  | "native"
  | "ok"
  | "pending"
  | "partial"
  | "failed";

export type LocalizeFieldsInput = {
  /** Source system of the product row. */
  sourceSystem: string;
  name: string;
  /** OFF / source Korean name when present. */
  nameKoFromSource?: string | null;
  brand_name?: string | null;
  manufacturer_name?: string | null;
  daily_dose_text?: string | null;
  how_to_take_text?: string | null;
  timing_text?: string | null;
  form?: string | null;
  ingredients?: Array<{ name: string; amount_text?: string | null }>;
};

export type LocalizeFieldsResult = {
  name: string;
  name_original: string | null;
  brand_name: string | null;
  manufacturer_name: string | null;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  timing_text: string | null;
  form: string | null;
  ingredients?: Array<{ name: string; amount_text?: string | null }>;
  attribution_claim: string | null;
  source_locale: string | null;
  display_locale: "ko";
  translation_method: TranslationMethod;
  translation_status: TranslationStatus;
  translated_at: string | null;
};

const ODBL_CLAIM_KO =
  "이 기록은 Open Food Facts(https://world.openfoodfacts.org) 정보를 포함하며, Open Database License(ODbL)로 제공됩니다.";

const HOW_TO_FALLBACK_KO =
  "라벨 및 Open Food Facts 성분 정보를 확인하세요.";

const HOW_TO_EN_MARKERS = [
  "see label",
  "open food facts",
  "best when taken",
  "as directed",
  "healthcare professional",
  "consult your physician",
  "consult a physician",
  "doctor or pharmacist",
  "for adult use only",
  "keep out of reach",
];

const GLOSSARY = INGREDIENT_GLOSSARY_KO;

/** Longest-key-first for multi-word replacement. */
const GLOSSARY_KEYS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);

function looksMostlyHangul(s: string): boolean {
  const letters = s.replace(/[^A-Za-z\uAC00-\uD7A3]/g, "");
  if (!letters.length) return true;
  const hangul = (letters.match(/[\uAC00-\uD7A3]/g) ?? []).length;
  return hangul / letters.length >= 0.5;
}

function looksLatinHeavy(s: string): boolean {
  const letters = s.replace(/[^A-Za-z\uAC00-\uD7A3]/g, "");
  if (!letters.length) return false;
  const latin = (letters.match(/[A-Za-z]/g) ?? []).length;
  return latin / letters.length >= 0.55;
}

/**
 * Case-insensitive glossary apply (longest keys first).
 * Single-token keys use word boundaries so "men" does not match inside "supplement".
 */
export function applyGlossary(text: string | null | undefined): string | null {
  if (text == null) return null;
  let out = text;
  for (const key of GLOSSARY_KEYS) {
    const esc = escapeRegExp(key);
    // Multi-word / hyphenated: substring ok; bare tokens: word boundary
    const needsBoundary = !/[\s-]/.test(key);
    const pattern = needsBoundary ? `\\b${esc}\\b` : esc;
    out = out.replace(new RegExp(pattern, "gi"), GLOSSARY[key]!);
  }
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const FORM_UNIT =
  "soft\\s*gels?|softgels?|capsules?|tablets?|gummies|gummy|chewables?|drops?|packets?|sachets?|scoops?";

/**
 * Common English dose lines → Korean (L1 templates).
 * Unknown patterns: glossary partial + leave remainder.
 */
export function localizeDoseText(text: string | null | undefined): {
  text: string | null;
  changed: boolean;
} {
  if (text == null || !text.trim()) return { text: null, changed: false };
  const raw = text.trim();
  const unitKo = (u: string) => applyGlossary(u.replace(/\s+/g, "")) ??
    applyGlossary(u) ??
    u;

  // Take 2 softgels daily, with food
  let m = raw.match(
    new RegExp(
      `^take\\s+(\\d+)\\s+(${FORM_UNIT})\\s+daily(?:,?\\s*(with (?:a )?meal|with food|with meals))?\\.?$`,
      "i",
    ),
  );
  if (m) {
    const n = m[1]!;
    const unit = unitKo(m[2]!);
    const meal = m[3] ? ", 식사와 함께" : "";
    return { text: `1일 ${n}${unit}${meal}`, changed: true };
  }

  // Take 1 capsule twice daily / Take 2 tablets 3 times a day
  m = raw.match(
    new RegExp(
      `^take\\s+(\\d+)\\s+(${FORM_UNIT})\\s+(once|twice|three times|(\\d+)\\s*times?)\\s+(daily|a day)(?:,?\\s*(with (?:a )?meal|with food))?\\.?$`,
      "i",
    ),
  );
  if (m) {
    const n = m[1]!;
    const unit = unitKo(m[2]!);
    const freqRaw = (m[3] ?? "").toLowerCase();
    let freq = "1일";
    if (freqRaw.startsWith("once")) freq = "1일 1회";
    else if (freqRaw.startsWith("twice")) freq = "1일 2회";
    else if (freqRaw.startsWith("three")) freq = "1일 3회";
    else if (m[4]) freq = `1일 ${m[4]}회`;
    const meal = m[6] ? ", 식사와 함께" : "";
    // "1일 2회, 1회 1캡슐"
    if (freq.includes("회")) {
      return {
        text: `${freq}, 1회 ${n}${unit}${meal}`,
        changed: true,
      };
    }
    return { text: `${freq} ${n}${unit}${meal}`, changed: true };
  }

  // 2 softgels per day with a meal
  m = raw.match(
    new RegExp(
      `^(\\d+)\\s+(${FORM_UNIT})\\s+per day(?:\\s+(with (?:a )?meal|with food))?\\.?$`,
      "i",
    ),
  );
  if (m) {
    const meal = m[3] ? ", 식사와 함께" : "";
    return {
      text: `1일 ${m[1]}${unitKo(m[2]!)}${meal}`,
      changed: true,
    };
  }

  // Suggested use: Take 1 softgel daily
  m = raw.match(
    new RegExp(
      `^suggested use:?\\s*take\\s+(\\d+)\\s+(${FORM_UNIT})\\s+daily(?:,?\\s*with food)?\\.?$`,
      "i",
    ),
  );
  if (m) {
    const meal = /with food/i.test(raw) ? ", 식사와 함께" : "";
    return {
      text: `권장: 1일 ${m[1]}${unitKo(m[2]!)}${meal}`,
      changed: true,
    };
  }

  // Serving size: 2 softgels
  m = raw.match(
    new RegExp(`^serving size:?\\s*(\\d+)\\s+(${FORM_UNIT})\\.?$`, "i"),
  );
  if (m) {
    return {
      text: `1회 분량 ${m[1]}${unitKo(m[2]!)}`,
      changed: true,
    };
  }

  // serving 2 softgels
  m = raw.match(/^serving\s+(.+)$/i);
  if (m) {
    const rest = applyGlossary(m[1]!) ?? m[1]!;
    return { text: `1회 분량 ${rest}`, changed: true };
  }

  const glossed = applyGlossary(raw) ?? raw;
  // quantity · serving X pattern from OFF
  const parts = glossed.split(/\s*·\s*/).map((p) => {
    if (/^serving\s+/i.test(p)) {
      return `1회 분량 ${p.replace(/^serving\s+/i, "")}`;
    }
    if (/^serving size:?\s*/i.test(p)) {
      return `1회 분량 ${p.replace(/^serving size:?\s*/i, "")}`;
    }
    return p;
  });
  const joined = parts.join(" · ");
  return { text: joined, changed: joined !== raw };
}

export function localizeHowToTake(text: string | null | undefined): {
  text: string | null;
  changed: boolean;
} {
  if (text == null || !text.trim()) return { text: null, changed: false };
  const raw = text.trim();
  const lower = raw.toLowerCase();
  if (HOW_TO_EN_MARKERS.some((m) => lower.includes(m))) {
    return { text: HOW_TO_FALLBACK_KO, changed: true };
  }
  if (looksMostlyHangul(raw)) return { text: raw, changed: false };
  const glossed = applyGlossary(raw) ?? raw;
  return { text: glossed, changed: glossed !== raw };
}

export function localizeTiming(text: string | null | undefined): {
  text: string | null;
  changed: boolean;
} {
  if (text == null || !text.trim()) return { text: null, changed: false };
  const raw = text.trim();
  if (looksMostlyHangul(raw)) return { text: raw, changed: false };
  const glossed = applyGlossary(raw) ?? raw;
  return { text: glossed, changed: glossed !== raw };
}

/** Keep form as stable code (softgel, capsule, …). */
export function normalizeFormCode(form: string | null | undefined): string | null {
  if (form == null || !form.trim()) return null;
  const f = form.trim().toLowerCase();
  if (f.includes("soft") && f.includes("gel")) return "softgel";
  if (f.includes("softgel")) return "softgel";
  if (f.includes("gummy") || f.includes("gummies")) return "gummy";
  if (f.includes("capsule")) return "capsule";
  if (f.includes("tablet") || f.includes("pill")) return "tablet";
  if (f.includes("chew")) return "chewable";
  if (f.includes("drop")) return "drop";
  if (f.includes("spray")) return "spray";
  if (f.includes("sachet") || f.includes("packet")) return "sachet";
  if (f.includes("powder")) return "powder";
  if (f.includes("liquid") || f.includes("stick")) return "liquid";
  return f;
}

export function localizeIngredientName(name: string): {
  name: string;
  changed: boolean;
} {
  const glossed = applyGlossary(name.trim()) ?? name.trim();
  return { name: glossed, changed: glossed !== name.trim() };
}

function isMfdsFamily(sourceSystem: string): boolean {
  return (
    sourceSystem === "mfds_catalog" ||
    sourceSystem === "barcode_map" ||
    sourceSystem === "mfds_issues"
  );
}

/**
 * Apply L0 + L1 localization for display fields.
 * Does not mutate content_hash inputs — caller hashes source fields separately.
 */
export function localizeProductFields(
  input: LocalizeFieldsInput,
): LocalizeFieldsResult {
  const now = new Date().toISOString();

  // MFDS / C005 path: already Korean
  if (isMfdsFamily(input.sourceSystem)) {
    return {
      name: input.name,
      name_original: null,
      brand_name: input.brand_name ?? null,
      manufacturer_name: input.manufacturer_name ?? null,
      daily_dose_text: input.daily_dose_text ?? null,
      how_to_take_text: input.how_to_take_text ?? null,
      timing_text: input.timing_text ?? null,
      form: normalizeFormCode(input.form),
      ingredients: input.ingredients,
      attribution_claim: null,
      source_locale: "ko",
      display_locale: "ko",
      translation_method: "native",
      translation_status: "native",
      translated_at: null,
    };
  }

  const nameOriginal = input.name;
  let name = input.name;
  let method: TranslationMethod = "none";
  let status: TranslationStatus = "pending";
  let anyChange = false;

  // L0: source Korean name
  const koName = input.nameKoFromSource?.trim();
  if (koName) {
    name = koName;
    method = "source_locale";
    status = "ok";
    anyChange = true;
  } else if (looksMostlyHangul(nameOriginal)) {
    name = nameOriginal;
    method = "source_locale";
    status = "ok";
  } else {
    // L1: glossary on product title (brand usually left as-is via partial replace)
    const glossed = applyGlossary(nameOriginal) ?? nameOriginal;
    if (glossed !== nameOriginal) {
      name = glossed;
      method = "glossary";
      anyChange = true;
      status = looksLatinHeavy(glossed) ? "partial" : "ok";
    } else {
      status = "pending";
      method = "none";
    }
  }

  const dose = localizeDoseText(input.daily_dose_text);
  const how = localizeHowToTake(input.how_to_take_text);
  const timing = localizeTiming(input.timing_text);
  if (dose.changed || how.changed || timing.changed) {
    anyChange = true;
    if (status === "pending" && method === "none") {
      method = "glossary";
      status = "partial";
    } else if (status === "pending") {
      status = "partial";
    }
  }

  let ingredients = input.ingredients;
  if (ingredients?.length) {
    ingredients = ingredients.map((ing) => {
      const r = localizeIngredientName(ing.name);
      const amt = ing.amount_text
        ? applyGlossary(ing.amount_text) ?? ing.amount_text
        : ing.amount_text;
      if (r.changed || (amt != null && amt !== ing.amount_text)) {
        anyChange = true;
        if (status === "pending") {
          method = method === "none" ? "glossary" : method;
          status = "partial";
        }
      }
      return { ...ing, name: r.name, amount_text: amt ?? null };
    });
  }

  const attribution =
    input.sourceSystem === "open_food_facts" ? ODBL_CLAIM_KO : null;

  return {
    name,
    name_original: nameOriginal !== name || looksLatinHeavy(nameOriginal)
      ? nameOriginal
      : nameOriginal,
    brand_name: input.brand_name ?? null,
    manufacturer_name: input.manufacturer_name ?? null,
    daily_dose_text: dose.text,
    how_to_take_text: how.text,
    timing_text: timing.text,
    form: normalizeFormCode(input.form),
    ingredients,
    attribution_claim: attribution,
    source_locale: "en",
    display_locale: "ko",
    translation_method: method,
    translation_status: status,
    translated_at: anyChange || status !== "pending" ? now : null,
  };
}

export { ODBL_CLAIM_KO, HOW_TO_FALLBACK_KO };
