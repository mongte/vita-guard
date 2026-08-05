/**
 * Ingredient education profiles (Korea-first, non-medical).
 * Used by catalog-resolve (L0/L1 path) and mobile product detail fallback.
 *
 * Rules:
 * - General food/supplement context only — NOT MFDS functional claims
 * - Always pair with disclaimer in UI / claim_text footer
 * - Match aliases case-insensitively (EN + KO)
 *
 * @see docs/design-catalog-ko-localization.md
 */

/** Curated consumer-segment ids (UI labels live in mobile ko.ts). */
export type ConsumerSegmentId =
  | "general_adult"
  | "office"
  | "sport_recovery"
  | "bone_joint"
  | "beauty_skin"
  | "vegan"
  | "senior"
  | "pregnancy_interest";

export type IngredientProfile = {
  /** Canonical Korean display name */
  nameKo: string;
  /** English / alias keys for matching (lowered) */
  aliases: string[];
  /** Short product-type line */
  productType?: string;
  /** Education blurb (no disease claims) */
  summaryKo: string;
  /** Optional related nutrients for UI chips */
  related?: string[];
  /**
   * Optional consumer-context chips (not medical suitability).
   * `pregnancy_interest` requires adjacent strengthened disclaimer in UI (KD-S18).
   */
  segments?: ConsumerSegmentId[];
};

export const INGREDIENT_EDU_DISCLAIMER_KO =
  "본 문구는 일반 정보이며 식약처 기능성 표시·질병 치료/예방을 의미하지 않습니다. 섭취 전 라벨과 전문가 상담을 권장합니다.";

/**
 * Curated profiles — expand over time from real scan traffic.
 * Order does not matter; matching uses longest alias first.
 */
export const INGREDIENT_PROFILES: IngredientProfile[] = [
  {
    nameKo: "맥주효모",
    aliases: [
      "brewer's yeast",
      "brewers yeast",
      "brewer yeast",
      "맥주효모",
      "맥주 효모",
    ],
    productType: "맥주효모(Brewer's Yeast) 식이보충제",
    summaryKo:
      "맥주효모는 단백질과 비타민B군을 포함하는 식품 원료로 알려져 있으며, 식이보충제·건강기능식품 원료로 사용됩니다.",
    related: ["비타민B군", "단백질"],
    segments: ["beauty_skin", "vegan"],
  },
  {
    nameKo: "뉴트리셔널 이스트",
    aliases: ["nutritional yeast", "뉴트리셔널 이스트", "영양효모"],
    productType: "뉴트리셔널 이스트 보충제",
    summaryKo:
      "뉴트리셔널 이스트는 비활성 효모로, 흔히 비타민B군·단백질을 포함하는 식품 원료로 사용됩니다.",
    related: ["비타민B군"],
    segments: ["vegan"],
  },
  {
    nameKo: "오메가3",
    aliases: [
      "omega-3",
      "omega 3",
      "omega3",
      "fish oil",
      "피쉬오일",
      "피쉬 오일",
      "어유",
      "오메가3",
      "epa",
      "dha",
    ],
    productType: "오메가3 / 어유 보충제",
    summaryKo:
      "오메가3(EPA·DHA 등)는 생선 기름 등에서 얻는 지방산으로, 식이보충제에 흔히 포함됩니다. 함량·형태는 제품 라벨을 확인하세요.",
    related: ["EPA", "DHA"],
    segments: ["general_adult", "senior"],
  },
  {
    nameKo: "비타민D",
    aliases: [
      "vitamin d",
      "vitamin d3",
      "vitamin d2",
      "cholecalciferol",
      "비타민d",
      "비타민 d",
      "비타민d3",
      "비타민 d3",
    ],
    productType: "비타민D 보충제",
    summaryKo:
      "비타민D는 뼈·칼슘 대사와 관련해 널리 알려진 지용성 비타민으로, 보충제 형태로 섭취되는 경우가 많습니다.",
    related: ["칼슘"],
    segments: ["bone_joint", "senior"],
  },
  {
    nameKo: "비타민C",
    aliases: [
      "vitamin c",
      "ascorbic acid",
      "비타민c",
      "비타민 c",
      "아스코르브산",
    ],
    productType: "비타민C 보충제",
    summaryKo:
      "비타민C(아스코르브산)는 항산화와 관련된 수용성 비타민으로, 다양한 제형의 보충제에 사용됩니다.",
    segments: ["general_adult", "office"],
  },
  {
    nameKo: "비타민B군",
    aliases: [
      "vitamin b complex",
      "b-complex",
      "b complex",
      "비타민b군",
      "비타민 b군",
      "비타민b 복합",
      "multivitamin b",
    ],
    productType: "비타민B군 보충제",
    summaryKo:
      "비타민B군은 에너지 대사 등 여러 생리 과정에 관여하는 수용성 비타민 묶음으로, 복합 보충제로 판매됩니다.",
    segments: ["office"],
  },
  {
    nameKo: "마그네슘",
    aliases: [
      "magnesium",
      "magnesium glycinate",
      "magnesium citrate",
      "magnesium oxide",
      "마그네슘",
      "산화마그네슘",
    ],
    productType: "마그네슘 보충제",
    summaryKo:
      "마그네슘은 신경·근육 기능 등과 관련해 흔히 언급되는 무기질로, 형태(글리시네이트·시트레이트 등)에 따라 흡수·특성이 다를 수 있습니다.",
    segments: ["office", "sport_recovery"],
  },
  {
    nameKo: "칼슘",
    aliases: ["calcium", "calcium citrate", "칼슘", "칼슘 시트레이트"],
    productType: "칼슘 보충제",
    summaryKo:
      "칼슘은 뼈·치아 구성과 관련해 널리 알려진 무기질입니다. 비타민D와 함께 설계된 제품이 많습니다.",
    related: ["비타민D"],
    segments: ["bone_joint", "senior"],
  },
  {
    nameKo: "아연",
    aliases: ["zinc", "zinc picolinate", "아연"],
    productType: "아연 보충제",
    summaryKo:
      "아연은 면역·세포 대사 등과 관련해 언급되는 미량 무기질로, 보충제·종합비타민에 자주 포함됩니다.",
    segments: ["general_adult"],
  },
  {
    nameKo: "철분",
    aliases: ["iron", "ferrous", "철분", "철"],
    productType: "철분 보충제",
    summaryKo:
      "철분은 적혈구·산소 운반과 관련해 알려진 무기질입니다. 과다 섭취 위험이 있어 라벨 용량을 지키세요.",
    /** Interest context only — not suitability/safety (KD-S18). */
    segments: ["pregnancy_interest", "general_adult"],
  },
  {
    nameKo: "루테인",
    aliases: ["lutein", "zeaxanthin", "루테인", "지아잔틴"],
    productType: "루테인·지아잔틴 눈 건강 보충제",
    summaryKo:
      "루테인·지아잔틴은 눈 황반 등에 존재하는 카로티노이드로, 눈 건강 관련 보충제에 흔히 사용됩니다.",
    segments: ["office", "senior"],
  },
  {
    nameKo: "코엔자임Q10",
    aliases: [
      "coenzyme q10",
      "coq10",
      "co q10",
      "ubiquinol",
      "코엔자임q10",
      "코큐텐",
    ],
    productType: "코엔자임Q10 보충제",
    summaryKo:
      "코엔자임Q10은 체내 에너지 대사에 관여하는 성분으로, 연질캡슐 등 보충제 형태로 판매됩니다.",
    segments: ["senior", "sport_recovery"],
  },
  {
    nameKo: "프로바이오틱스",
    aliases: [
      "probiotic",
      "probiotics",
      "lactobacillus",
      "bifidobacterium",
      "프로바이오틱스",
      "유산균",
    ],
    productType: "프로바이오틱스(유산균) 보충제",
    summaryKo:
      "프로바이오틱스는 특정 미생물 균주를 포함하는 제품군으로, 균주·CFU·보관 조건은 제품마다 다릅니다.",
    segments: ["general_adult"],
  },
  {
    nameKo: "콜라겐",
    aliases: [
      "collagen",
      "collagen peptides",
      "hydrolyzed collagen",
      "콜라겐",
      "콜라겐 펩타이드",
    ],
    productType: "콜라겐 보충제",
    summaryKo:
      "콜라겐은 피부·결합조직 구성 단백질로, 펩타이드·분말 형태 보충제로 섭취되는 경우가 많습니다.",
    segments: ["beauty_skin"],
  },
  {
    nameKo: "밀크씨슬",
    aliases: ["milk thistle", "silymarin", "밀크씨슬", "실리마린"],
    productType: "밀크씨슬 추출물 보충제",
    summaryKo:
      "밀크씨슬(실리마린)은 식물 추출물로, 간 건강 관련 보충제 원료로 널리 사용됩니다.",
    segments: ["general_adult"],
  },
  {
    nameKo: "홍삼",
    aliases: ["red ginseng", "ginseng", "홍삼", "인삼"],
    productType: "홍삼·인삼 관련 제품",
    summaryKo:
      "홍삼·인삼은 국내에서 건강기능식품 원료로도 쓰이는 식물 원료입니다. 기능성 표시 여부는 개별 제품·식약처 정보를 확인하세요.",
    segments: ["office", "senior"],
  },
  {
    nameKo: "아슈와간다",
    aliases: ["ashwagandha", "withania", "아슈와간다", "아슈와간다"],
    productType: "아슈와간다 추출물 보충제",
    summaryKo:
      "아슈와간다는 허브 추출물로, 스트레스·적응 관련 해외 보충제에 자주 사용됩니다. 국내 기능성 여부는 제품별로 다릅니다.",
    segments: ["office", "sport_recovery"],
  },
  {
    nameKo: "강황·커큐민",
    aliases: ["turmeric", "curcumin", "강황", "커큐민", "울금"],
    productType: "강황·커큐민 보충제",
    summaryKo:
      "강황의 주요 성분인 커큐민은 식물성 폴리페놀로, 추출물 보충제로 판매됩니다.",
    segments: ["bone_joint"],
  },
  {
    nameKo: "멜라토닌",
    aliases: ["melatonin", "멜라토닌"],
    productType: "멜라토닌 관련 제품",
    summaryKo:
      "멜라토닌은 수면 주기와 관련해 알려진 성분입니다. 국가·규제에 따라 판매 형태가 다르니 라벨·규제를 확인하세요.",
    segments: ["office"],
  },
  {
    nameKo: "멀티비타민",
    aliases: [
      "multivitamin",
      "multi vitamin",
      "multi-vitamin",
      "멀티비타민",
      "종합비타민",
    ],
    productType: "멀티비타민·종합 영양 보충제",
    summaryKo:
      "멀티비타민은 여러 비타민·무기질을 한 제품에 담은 보충제입니다. 함량·대상(성인·임산부 등)은 라벨을 확인하세요.",
    /**
     * No pregnancy_interest on generic multi (men’s/kids/sport multis are noisy).
     * Prenatal interest still surfaces when iron (or future prenatal) profiles match.
     */
    segments: ["general_adult"],
  },
  {
    nameKo: "글루코사민",
    aliases: ["glucosamine", "chondroitin", "글루코사민", "콘드로이틴"],
    productType: "글루코사민·콘드로이틴 관절 관련 보충제",
    summaryKo:
      "글루코사민·콘드로이틴은 관절 건강 관련 보충제에 자주 조합되는 성분입니다.",
    segments: ["bone_joint", "senior"],
  },
  {
    nameKo: "크레아틴",
    aliases: ["creatine", "creatine monohydrate", "크레아틴"],
    productType: "크레아틴 보충제",
    summaryKo:
      "크레아틴은 운동·근력 관련 보충제로 널리 쓰이는 성분으로, 모노하이드레이트 형태가 일반적입니다.",
    segments: ["sport_recovery"],
  },
  {
    nameKo: "유청 단백질",
    aliases: ["whey protein", "whey", "유청", "유청 단백질", "웨이 프로틴"],
    productType: "유청 단백질 보충제",
    summaryKo:
      "유청 단백질은 우유에서 얻는 단백질 원료로, 분말 보충제 형태로 흔히 섭취됩니다.",
    segments: ["sport_recovery"],
  },
];

export type IngredientEduMatch = {
  profile: IngredientProfile;
  matchedAlias: string;
};

function normalizeHay(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Alias match: multi-word substring; short tokens use word boundaries (avoid dha∈ashwagandha). */
function aliasMatches(hay: string, alias: string): boolean {
  const a = normalizeHay(alias);
  if (!a) return false;
  if (a.includes(" ") || a.includes("-") || a.length >= 5) {
    return hay.includes(a);
  }
  // Short tokens (epa, dha, iron, zinc, …)
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(a)}(?:[^\\p{L}\\p{N}]|$)`, "iu");
  return re.test(hay);
}

/** Longest-alias first match against free text (name, ingredient list). */
export function matchIngredientProfiles(
  texts: string[],
  limit = 3,
): IngredientEduMatch[] {
  const hay = texts.map(normalizeHay).filter(Boolean).join(" | ");
  if (!hay) return [];

  type Cand = IngredientEduMatch & { aliasLen: number };
  const cands: Cand[] = [];

  for (const profile of INGREDIENT_PROFILES) {
    let best: string | null = null;
    for (const alias of profile.aliases) {
      const a = normalizeHay(alias);
      if (!a) continue;
      if (aliasMatches(hay, a) && (!best || a.length > best.length)) {
        best = a;
      }
    }
    if (best) {
      cands.push({ profile, matchedAlias: best, aliasLen: best.length });
    }
  }

  cands.sort((a, b) => b.aliasLen - a.aliasLen);
  // Deduplicate by nameKo
  const seen = new Set<string>();
  const out: IngredientEduMatch[] = [];
  for (const c of cands) {
    if (seen.has(c.profile.nameKo)) continue;
    seen.add(c.profile.nameKo);
    out.push({ profile: c.profile, matchedAlias: c.matchedAlias });
    if (out.length >= limit) break;
  }
  return out;
}

export function formatIngredientEduClaim(profile: IngredientProfile): string {
  return (
    `원료 안내(참고) · ${profile.nameKo}: ${profile.summaryKo} ${INGREDIENT_EDU_DISCLAIMER_KO}`
  );
}

export function formatProductTypeClaim(profile: IngredientProfile): string {
  const t = profile.productType ?? `${profile.nameKo} 관련 보충제`;
  return `제품 유형: ${t} · 해외·참고 정보 (식약처 기능성 표시 아님)`;
}

/** Build info claims from product name + ingredient names. */
export function buildIngredientEduClaims(input: {
  productName: string;
  ingredientNames?: string[];
}): Array<{ claim_text: string; claim_code: string }> {
  const texts = [input.productName, ...(input.ingredientNames ?? [])];
  const matches = matchIngredientProfiles(texts, 3);
  if (!matches.length) return [];

  const claims: Array<{ claim_text: string; claim_code: string }> = [];
  // One product_type from top match
  claims.push({
    claim_code: "product_type",
    claim_text: formatProductTypeClaim(matches[0]!.profile),
  });
  for (const m of matches) {
    claims.push({
      claim_code: "ingredient_edu",
      claim_text: formatIngredientEduClaim(m.profile),
    });
  }
  return claims;
}

/** Infer primary KO ingredient names to attach to product_ingredients. */
export function inferPrimaryIngredientsFromText(
  productName: string,
): Array<{ name: string; is_primary: boolean }> {
  const matches = matchIngredientProfiles([productName], 2);
  return matches.map((m, i) => ({
    name: m.profile.nameKo,
    is_primary: i === 0,
  }));
}
