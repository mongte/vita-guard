/**
 * Client-side ingredient education (same profiles as Edge).
 * Fallback when detail RPC has no ingredient_edu claims yet (offline / legacy rows).
 *
 * Metro resolves monorepo path via watchFolders (workspace root).
 */

import {
  buildIngredientEduClaims,
  INGREDIENT_EDU_DISCLAIMER_KO,
  matchIngredientProfiles,
  type ConsumerSegmentId,
  type IngredientProfile,
} from '../../../../../supabase/functions/_shared/i18n/ingredient-profiles-ko';

import {
  composeProductNarrative,
  filterEduCardsAgainstHero,
  resolveConsumerSegments,
  type ConsumerSegment,
  type ProductNarrative,
} from './narrative';
import type { ProductCore } from './schemas';

export type EduCard = {
  nameKo: string;
  summaryKo: string;
  productType?: string;
  related?: string[];
  /** Curated consumer segments from the matched profile (if any). */
  segments?: ConsumerSegmentId[];
  source: 'claim' | 'profile';
};

export { INGREDIENT_EDU_DISCLAIMER_KO };
export type { ConsumerSegment, ConsumerSegmentId, ProductNarrative };
export {
  composeProductNarrative,
  filterEduCardsAgainstHero,
  resolveConsumerSegments,
} from './narrative';

/** Parse server claims with claim_code ingredient_edu / product_type. */
export function eduFromClaims(
  claims: Array<{ claim_text: string; claim_code?: string | null }>,
): { productTypes: string[]; eduCards: EduCard[] } {
  const productTypes: string[] = [];
  const eduCards: EduCard[] = [];
  for (const c of claims) {
    if (c.claim_code === 'product_type') {
      productTypes.push(c.claim_text);
    } else if (c.claim_code === 'ingredient_edu') {
      eduCards.push({
        nameKo: '원료',
        summaryKo: c.claim_text,
        source: 'claim',
      });
    }
  }
  return { productTypes, eduCards };
}

/** Fallback: match product name + ingredient rows against profiles. */
export function eduFromProductText(
  productName: string,
  ingredientNames: string[],
): { productTypes: string[]; eduCards: EduCard[]; profiles: IngredientProfile[] } {
  const matches = matchIngredientProfiles(
    [productName, ...ingredientNames],
    3,
  );
  if (!matches.length) {
    return { productTypes: [], eduCards: [], profiles: [] };
  }
  const productTypes = matches[0]?.profile.productType
    ? [
        `제품 유형: ${matches[0].profile.productType} · 해외·참고 정보 (식약처 기능성 표시 아님)`,
      ]
    : [];
  const eduCards: EduCard[] = matches.map((m) => ({
    nameKo: m.profile.nameKo,
    summaryKo: m.profile.summaryKo,
    productType: m.profile.productType,
    related: m.profile.related,
    segments: m.profile.segments,
    source: 'profile' as const,
  }));
  return {
    productTypes,
    eduCards,
    profiles: matches.map((m) => m.profile),
  };
}

export function resolveProductEdu(input: {
  productName: string;
  nameOriginal?: string | null;
  ingredientNames: string[];
  claims: Array<{ claim_text: string; claim_code?: string | null }>;
}): {
  productTypes: string[];
  eduCards: EduCard[];
  fromServer: boolean;
  /** Profiles matched client-side (for segments / narrative). */
  profiles: IngredientProfile[];
  segments: ConsumerSegment[];
} {
  const fromClaims = eduFromClaims(input.claims);
  // Segments: independent full-match union (not edu top-N). See resolveConsumerSegments.
  const segments = resolveConsumerSegments({
    productName: input.productName,
    nameOriginal: input.nameOriginal,
    ingredientNames: input.ingredientNames,
  });
  // Edu cards / productType: top matches only (display limit).
  const texts = [
    input.productName,
    input.nameOriginal?.trim() ?? '',
    ...input.ingredientNames,
  ];
  const eduProfileMatches = matchIngredientProfiles(texts, 3);
  const profiles = eduProfileMatches.map((m) => m.profile);

  if (fromClaims.eduCards.length > 0 || fromClaims.productTypes.length > 0) {
    // Enrich claim cards with segments when profile name matches.
    const eduCards = fromClaims.eduCards.map((card) => {
      if (card.source !== 'claim') return card;
      const hit = profiles.find(
        (p) =>
          card.summaryKo.includes(p.nameKo) ||
          card.summaryKo.toLowerCase().includes(p.nameKo.toLowerCase()),
      );
      return hit?.segments?.length
        ? { ...card, nameKo: hit.nameKo, segments: hit.segments }
        : card;
    });
    return {
      productTypes: fromClaims.productTypes,
      eduCards,
      fromServer: true,
      profiles,
      segments,
    };
  }

  const fb = eduFromProductText(input.productName, input.ingredientNames);
  // Also try original EN name if KO path was empty.
  if (
    fb.eduCards.length === 0 &&
    input.nameOriginal?.trim() &&
    input.nameOriginal.trim() !== input.productName.trim()
  ) {
    const en = eduFromProductText(input.nameOriginal, input.ingredientNames);
    return {
      ...en,
      fromServer: false,
      profiles: en.profiles.length ? en.profiles : profiles,
      segments,
    };
  }

  return {
    productTypes: fb.productTypes,
    eduCards: fb.eduCards,
    fromServer: false,
    profiles: fb.profiles.length ? fb.profiles : profiles,
    segments,
  };
}

export type { IngredientProfile };
export { buildIngredientEduClaims, matchIngredientProfiles };

/** Convenience: full detail enrichment for ProductDetailPage. */
export function resolveProductDetailEnrichment(input: {
  product: ProductCore;
  ingredientNames: string[];
  claims: Array<{ claim_text: string; claim_code?: string | null }>;
}): {
  productTypes: string[];
  eduCards: EduCard[];
  fromServer: boolean;
  segments: ConsumerSegment[];
  narrative: ProductNarrative | null;
  profiles: IngredientProfile[];
} {
  const edu = resolveProductEdu({
    productName: input.product.name,
    nameOriginal: input.product.name_original,
    ingredientNames: input.ingredientNames,
    claims: input.claims,
  });
  const narrative = composeProductNarrative({
    product: input.product,
    productTypeLines: edu.productTypes,
    profileProductType: edu.profiles[0]?.productType ?? null,
  });
  const eduCards = filterEduCardsAgainstHero(
    edu.eduCards,
    narrative?.summary_ko,
  );
  return {
    productTypes: edu.productTypes,
    eduCards,
    fromServer: edu.fromServer,
    segments: edu.segments,
    narrative,
    profiles: edu.profiles,
  };
}
