export {
  getProductDetail,
  matchProducts,
  ProductApiError,
  type MatchProductsParams,
} from './api';
export {
  catalogResolveLive,
  isLiveCatalogResolveEnabled,
  type CatalogResolveLiveResult,
} from './catalog-resolve-api';
export {
  getOfflineCatalogBundle,
  offlineCatalogMeta,
  offlineMatchByBarcode,
  offlineProductCard,
  type OfflineCatalogBundle,
  type OfflineClaim,
  type OfflineIngredient,
  type OfflineProductCard,
} from './offline-catalog';
export {
  dataSourceSchema,
  matchMethodSchema,
  productClaimSchema,
  productCoreSchema,
  productDetailSchema,
  productIngredientSchema,
  productMatchListSchema,
  productMatchSchema,
  trustIssueSchema,
  type DataSource,
  type ProductClaim,
  type ProductCore,
  type ProductDetail,
  type ProductIngredient,
  type ProductMatch,
  type TrustIssue,
} from './schemas';
export {
  resolveProductEdu,
  resolveProductDetailEnrichment,
  composeProductNarrative,
  filterEduCardsAgainstHero,
  resolveConsumerSegments,
  INGREDIENT_EDU_DISCLAIMER_KO,
  type EduCard,
  type ConsumerSegment,
  type ProductNarrative,
} from './ingredient-edu';
