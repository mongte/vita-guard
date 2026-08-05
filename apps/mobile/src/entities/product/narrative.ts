/**
 * Product detail hero narrative + consumer segments (client compose).
 * Catalog fields + curated ingredient profiles only — never invent MFDS 기능성.
 *
 * @see docs/design-scan-rich-alarm-community.md Part A
 */

import type { ConsumerSegmentId } from '../../../../../supabase/functions/_shared/i18n/ingredient-profiles-ko';
import { matchIngredientProfiles } from '../../../../../supabase/functions/_shared/i18n/ingredient-profiles-ko';

import { ko } from '@/shared/i18n/ko';

import type { ProductCore } from './schemas';

export type ProductNarrative = {
  /** Hero only: 2–3 lines max; ko primary */
  summary_ko: string;
  source: 'catalog_fields' | 'ingredient_profile' | 'manual';
  attribution?: string;
  /**
   * Extra non-functional note under hero when type came from profile/edu
   * (type-line disclaimer is stripped for readability; keep adjacent safety copy).
   */
  nonFunctionalNote?: string;
};

export type ConsumerSegment = {
  id: ConsumerSegmentId;
  label_ko: string;
  /** curated = profile segments; inferred = safe default (general_adult) */
  confidence: 'curated' | 'inferred';
};

/** Display priority when collecting from multiple profiles (max 1–3 chips). */
const SEGMENT_PRIORITY: ConsumerSegmentId[] = [
  'pregnancy_interest',
  'sport_recovery',
  'bone_joint',
  'beauty_skin',
  'vegan',
  'office',
  'senior',
  'general_adult',
];

const MAX_SEGMENTS = 3;

/** Safe id set for auto-chips (matches design vocabulary). */
const SAFE_SEGMENT_IDS = new Set<string>(SEGMENT_PRIORITY);

function segmentLabel(id: ConsumerSegmentId): string {
  return ko.product.segmentLabels[id] ?? id;
}

/**
 * High limit so segment union is not capped by edu top-N ranking.
 * Chip display is still capped at MAX_SEGMENTS via SEGMENT_PRIORITY.
 * (KD-S18 pregnancy chip must not depend on alias-length edu rank.)
 */
const SEGMENT_MATCH_LIMIT = 64;

/**
 * Resolve consumer segment chips from matched ingredient profiles.
 * Scans all matched profiles (not edu top-3/5), then caps chips at 1–3.
 * Defaults to general_adult when empty.
 */
export function resolveConsumerSegments(input: {
  productName: string;
  nameOriginal?: string | null;
  ingredientNames: string[];
}): ConsumerSegment[] {
  const texts = [
    input.productName,
    input.nameOriginal?.trim() ?? '',
    ...input.ingredientNames,
  ].filter(Boolean);

  // Unlimited-for-practical-purposes: do not reuse edu top-N rank for KD-S18.
  const matches = matchIngredientProfiles(texts, SEGMENT_MATCH_LIMIT);
  const confidenceById = new Map<ConsumerSegmentId, 'curated' | 'inferred'>();

  for (const m of matches) {
    for (const raw of m.profile.segments ?? []) {
      if (!SAFE_SEGMENT_IDS.has(raw)) continue;
      const id = raw as ConsumerSegmentId;
      if (!confidenceById.has(id)) {
        confidenceById.set(id, 'curated');
      }
    }
  }

  if (confidenceById.size === 0) {
    return [
      {
        id: 'general_adult',
        label_ko: segmentLabel('general_adult'),
        confidence: 'inferred',
      },
    ];
  }

  const ordered: ConsumerSegment[] = [];
  for (const id of SEGMENT_PRIORITY) {
    const conf = confidenceById.get(id);
    if (!conf) continue;
    ordered.push({ id, label_ko: segmentLabel(id), confidence: conf });
    if (ordered.length >= MAX_SEGMENTS) break;
  }
  return ordered;
}

/** Strip "제품 유형: … · 해외·참고 …" claim wrapper when present. */
export function cleanProductTypeLine(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^제품\s*유형\s*:\s*/i, '');
  s = s.replace(/\s*·\s*해외·참고\s*정보\s*\(식약처\s*기능성\s*표시\s*아님\)\s*$/i, '');
  return s.trim();
}

function normalizeForCompare(s: string): string {
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * KD-S19: drop edu cards whose full content is already in the hero body.
 * Does not use magic length thresholds or brittle productType prefixes.
 */
export function filterEduCardsAgainstHero<
  T extends { summaryKo: string; productType?: string; source: string },
>(cards: T[], heroSummaryKo: string | null | undefined): T[] {
  const heroNorm = normalizeForCompare(heroSummaryKo ?? '');
  if (!heroNorm) return cards;

  const heroType = normalizeForCompare(heroSummaryKo!.split('\n')[0]?.split(' · ')[0] ?? '');

  return cards.filter((card) => {
    const summary = normalizeForCompare(card.summaryKo);
    // Full summary already shown in hero → skip
    if (summary && heroNorm.includes(summary)) return false;

    if (card.productType) {
      const pt = normalizeForCompare(cleanProductTypeLine(card.productType));
      // Card only restates productType already used as hero type, with no extra summary
      if (pt && summary === pt && heroType && (heroType === pt || heroNorm.includes(pt))) {
        return false;
      }
    }
    return true;
  });
}

function shortenGist(text: string, maxLen = 48): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen - 1).trim()}…`;
}

/**
 * One-line timing/dose gist from catalog free-text (not a full MetaRow dump).
 */
export function composeDoseTimingGist(product: Pick<
  ProductCore,
  'daily_dose_text' | 'how_to_take_text' | 'timing_text'
>): string | null {
  const dose = product.daily_dose_text?.trim();
  const timing = product.timing_text?.trim();
  const how = product.how_to_take_text?.trim();

  const parts: string[] = [];
  if (dose) parts.push(shortenGist(dose, 36));
  if (timing) parts.push(shortenGist(timing, 28));
  else if (how) parts.push(shortenGist(how, 28));

  if (parts.length === 0) return null;
  return parts.join(', ');
}

/**
 * Hero narrative: productType/form · dose/timing gist.
 * Never invents MFDS functional claims; attribution always non-functional.
 */
export function composeProductNarrative(input: {
  product: ProductCore;
  /** Clean product-type lines (from edu or profile). */
  productTypeLines?: string[];
  /** Top matched profile productType when claims empty. */
  profileProductType?: string | null;
}): ProductNarrative | null {
  const { product } = input;
  const formLabel = product.form?.trim()
    ? ko.product.formLabel(product.form)
    : null;

  let typeLine: string | null = null;
  let source: ProductNarrative['source'] = 'catalog_fields';

  const fromEdu = input.productTypeLines
    ?.map(cleanProductTypeLine)
    .find((s) => s.length > 0);
  if (fromEdu) {
    typeLine = fromEdu;
    source = 'ingredient_profile';
  } else if (input.profileProductType?.trim()) {
    typeLine = input.profileProductType.trim();
    source = 'ingredient_profile';
  } else if (formLabel) {
    typeLine = formLabel;
    source = 'catalog_fields';
  }

  const gist = composeDoseTimingGist(product);
  if (!typeLine && !gist) return null;

  const head = typeLine ?? formLabel ?? '보충제';
  const summary =
    typeLine && gist
      ? `${shortenGist(typeLine, 40)} · ${gist}`
      : gist
        ? gist
        : shortenGist(head, 60);

  // Optional second line: form when type was ingredient-based and form differs
  const lines = [summary];
  if (
    formLabel &&
    typeLine &&
    !typeLine.includes(formLabel) &&
    lines[0]!.length < 50
  ) {
    lines.push(formLabel);
  }

  return {
    summary_ko: lines.slice(0, 2).join('\n'),
    source,
    attribution: ko.product.narrativeAttribution,
    // Profile/edu type lines may include soft category wording; keep non-functional note adjacent.
    nonFunctionalNote:
      source === 'ingredient_profile'
        ? ko.product.ingredientEduDisclaimer
        : undefined,
  };
}
