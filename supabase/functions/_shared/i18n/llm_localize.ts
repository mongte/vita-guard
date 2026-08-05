/**
 * L2 catalog localization via OpenAI-compatible Chat Completions.
 * Fail-open: timeout / missing key / parse error → null (keep L0/L1).
 *
 * Env (Edge secrets or process.env for scripts):
 *   CATALOG_LLM_API_KEY   — required
 *   CATALOG_LLM_BASE_URL  — default https://api.openai.com/v1
 *   CATALOG_LLM_MODEL     — default gpt-4o-mini
 *   FF_CATALOG_LLM_LOCALIZE — "false" to hard-disable
 *
 * @see docs/design-catalog-ko-localization.md
 */

import type { LocalizeFieldsResult, TranslationStatus } from "./localize_product.ts";

export type LlmLocalizePayload = {
  name: string;
  daily_dose_text: string | null;
  how_to_take_text: string | null;
  timing_text: string | null;
  ingredients?: Array<{ name: string; amount_text?: string | null }>;
};

export type LlmConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
};

/** Works on Deno Edge and Node (scripts). */
function envGet(key: string): string | undefined {
  try {
    // deno-lint-ignore no-explicit-any
    const d = (globalThis as any).Deno;
    if (d?.env?.get) {
      const v = d.env.get(key);
      if (v != null && v !== "") return String(v);
    }
  } catch {
    /* ignore */
  }
  try {
    // deno-lint-ignore no-explicit-any
    const p = (globalThis as any).process;
    if (p?.env && typeof p.env[key] === "string" && p.env[key]) {
      return p.env[key] as string;
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

const SYSTEM_PROMPT = `You localize dietary-supplement catalog fields from English (or mixed) to Korean for a Korea-first consumer app.

Return ONLY a single JSON object (no markdown) with keys:
  name (string)
  daily_dose_text (string|null)
  how_to_take_text (string|null)
  timing_text (string|null)
  ingredients (optional array of { name, amount_text })

Hard rules:
- Do NOT invent 식약처(MFDS) functional claims, medical benefits, or efficacy language.
- Do NOT add safety warnings that were not in the source.
- Keep overseas brand / proper nouns in Latin when they are brand names (e.g. California Gold Nutrition).
- Translate product type words (Omega-3, Fish Oil, softgel, …) into natural Korean.
- Preserve all numbers and units (mg, IU, µg, g, CFU).
- how_to_take_text / timing: short practical Korean; if source is generic "see label", use: "라벨 및 Open Food Facts 성분 정보를 확인하세요."
- If a field is null/empty in input, keep it null.
- Prefer concise retail Korean over literal word-for-word translation.`;

export function isLlmLocalizeEnabled(): boolean {
  return envGet("FF_CATALOG_LLM_LOCALIZE") !== "false";
}

export function readLlmConfigFromEnv(timeoutMs = 2500): LlmConfig | null {
  if (!isLlmLocalizeEnabled()) return null;
  const apiKey =
    envGet("CATALOG_LLM_API_KEY") ??
    envGet("OPENAI_API_KEY") ??
    envGet("OPENROUTER_API_KEY") ??
    envGet("XAI_API_KEY") ??
    "";
  if (!apiKey.trim()) return null;
  const baseUrl = (
    envGet("CATALOG_LLM_BASE_URL") ??
    envGet("OPENAI_BASE_URL") ??
    "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model =
    envGet("CATALOG_LLM_MODEL") ?? envGet("OPENAI_MODEL") ?? "gpt-4o-mini";
  return { apiKey: apiKey.trim(), baseUrl, model, timeoutMs };
}

export function needsLlmLocalize(
  status: TranslationStatus | string | null | undefined,
): boolean {
  return status === "pending" || status === "partial";
}

export function mergeLlmLocalization(
  base: LocalizeFieldsResult,
  llm: LlmLocalizePayload,
): LocalizeFieldsResult {
  const name = llm.name?.trim() || base.name;
  return {
    ...base,
    name,
    // Keep original EN title for search / UI "원문"
    name_original: base.name_original ?? base.name,
    daily_dose_text:
      llm.daily_dose_text !== undefined
        ? llm.daily_dose_text
        : base.daily_dose_text,
    how_to_take_text:
      llm.how_to_take_text !== undefined
        ? llm.how_to_take_text
        : base.how_to_take_text,
    timing_text:
      llm.timing_text !== undefined ? llm.timing_text : base.timing_text,
    ingredients: llm.ingredients?.length
      ? llm.ingredients.map((ing) => ({
          name: ing.name,
          amount_text: ing.amount_text ?? null,
        }))
      : base.ingredients,
    translation_method: "llm",
    translation_status: "ok",
    translated_at: new Date().toISOString(),
  };
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("llm_json_parse");
  }
}

function parsePayload(raw: unknown): LlmLocalizePayload | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (!name) return null;
  const strOrNull = (v: unknown): string | null => {
    if (v == null) return null;
    if (typeof v !== "string") return null;
    const s = v.trim();
    return s.length ? s : null;
  };
  let ingredients: LlmLocalizePayload["ingredients"];
  if (Array.isArray(o.ingredients)) {
    ingredients = o.ingredients
      .map((row) => {
        if (!row || typeof row !== "object") return null;
        const r = row as Record<string, unknown>;
        const n = typeof r.name === "string" ? r.name.trim() : "";
        if (!n) return null;
        return { name: n, amount_text: strOrNull(r.amount_text) };
      })
      .filter(Boolean) as NonNullable<LlmLocalizePayload["ingredients"]>;
  }
  return {
    name,
    daily_dose_text: strOrNull(o.daily_dose_text),
    how_to_take_text: strOrNull(o.how_to_take_text),
    timing_text: strOrNull(o.timing_text),
    ingredients,
  };
}

/**
 * Call OpenAI-compatible chat.completions. Returns null on any failure.
 */
export async function llmLocalizeFields(
  input: {
    name: string;
    name_original?: string | null;
    brand_name?: string | null;
    daily_dose_text?: string | null;
    how_to_take_text?: string | null;
    timing_text?: string | null;
    form?: string | null;
    ingredients?: Array<{ name: string; amount_text?: string | null }>;
  },
  config: LlmConfig,
): Promise<LlmLocalizePayload | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const userPayload = {
      name: input.name_original ?? input.name,
      brand_name: input.brand_name ?? null,
      daily_dose_text: input.daily_dose_text ?? null,
      how_to_take_text: input.how_to_take_text ?? null,
      timing_text: input.timing_text ?? null,
      form: input.form ?? null,
      ingredients: input.ingredients ?? [],
      draft_ko_name: input.name,
    };
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content:
              "Localize this product JSON to Korean:\n" +
              JSON.stringify(userPayload),
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("llm_localize_http", res.status, await res.text());
      return null;
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;
    return parsePayload(extractJsonObject(content));
  } catch (e) {
    console.error("llm_localize_error", e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
