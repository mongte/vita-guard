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
  type IngredientProfile,
} from '../../../../../supabase/functions/_shared/i18n/ingredient-profiles-ko';

export type EduCard = {
  nameKo: string;
  summaryKo: string;
  productType?: string;
  related?: string[];
  source: 'claim' | 'profile';
};

export { INGREDIENT_EDU_DISCLAIMER_KO };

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
): { productTypes: string[]; eduCards: EduCard[] } {
  const matches = matchIngredientProfiles(
    [productName, ...ingredientNames],
    3,
  );
  if (!matches.length) return { productTypes: [], eduCards: [] };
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
    source: 'profile' as const,
  }));
  return { productTypes, eduCards };
}

export function resolveProductEdu(input: {
  productName: string;
  ingredientNames: string[];
  claims: Array<{ claim_text: string; claim_code?: string | null }>;
}): {
  productTypes: string[];
  eduCards: EduCard[];
  fromServer: boolean;
} {
  const fromClaims = eduFromClaims(input.claims);
  if (fromClaims.eduCards.length > 0 || fromClaims.productTypes.length > 0) {
    return {
      productTypes: fromClaims.productTypes,
      eduCards: fromClaims.eduCards,
      fromServer: true,
    };
  }
  const fb = eduFromProductText(input.productName, input.ingredientNames);
  return { ...fb, fromServer: false };
}

export type { IngredientProfile };
export { buildIngredientEduClaims, matchIngredientProfiles };
