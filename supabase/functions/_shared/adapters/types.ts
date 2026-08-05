/**
 * Catalog / issues adapter contracts (design § Ingest architecture).
 * Shared by Edge functions and offline seed scripts (no Deno-only APIs).
 */

export type SourceSystem =
  | 'mfds_catalog'
  | 'mfds_issues'
  | 'barcode_map'
  | 'nih_dsld'
  | 'open_food_facts'
  | 'manual';

/** Higher number = higher authority for scalar overwrite. */
export const SOURCE_PRIORITY: Record<SourceSystem, number> = {
  mfds_catalog: 100,
  barcode_map: 50,
  /** US NIH Dietary Supplement Label Database — richer than sparse OFF. */
  nih_dsld: 40,
  open_food_facts: 30,
  manual: 10,
  mfds_issues: 0,
};

/** Claims/ingredients wipe-replace allowlist (MVP: mfds_catalog only). */
export const CLAIMS_AUTHORITATIVE_SOURCES: ReadonlySet<SourceSystem> = new Set([
  'mfds_catalog',
]);

export interface RawRecord {
  source: SourceSystem;
  sourceRecordId: string;
  payload: Record<string, unknown>;
  fetchedAt: string;
}

export interface NormalizedClaim {
  claimText: string;
  claimCode?: string;
  sourceSystem: SourceSystem;
}

export interface NormalizedIngredient {
  /** Display name; de-dupe key is lower(trim(name)). */
  name: string;
  amountValue?: number;
  amountUnit?: string;
  amountText?: string;
  isPrimary?: boolean;
}

export interface NormalizedProduct {
  externalKey: string;
  name: string;
  brandName?: string;
  manufacturerName?: string;
  /** Digits-only via normalizeBarcode(); undefined if missing. */
  barcode?: string;
  reportNo?: string;
  dailyDoseText?: string;
  howToTakeText?: string;
  timingText?: string;
  minIntervalHours?: number;
  form?: string;
  claims: NormalizedClaim[];
  ingredients: NormalizedIngredient[];
  raw: Record<string, unknown>;
  contentHash: string;
  /** Optional fixture / seed metadata (not hashed). */
  dataCompleteness?: number;
  isSearchable?: boolean;
  isActive?: boolean;
  /** Fixture product id for deterministic seed (optional). */
  id?: string;
  fixtureTag?: string;
}

export interface NormalizedIssue {
  externalKey: string;
  issueType: 'recall' | 'sales_ban' | 'non_compliance' | 'other';
  status: 'active' | 'resolved' | 'unknown';
  title: string;
  summary?: string;
  body?: string;
  sourceUrl?: string;
  publishedAt?: string;
  raw: Record<string, unknown>;
  contentHash?: string;
  id?: string;
  /** Join hints extracted from notice payload (linker inputs). */
  productReportNo?: string;
  productBarcode?: string;
  productName?: string;
  manufacturerName?: string;
  brandName?: string;
}

export type IssueLinkMethod =
  | 'exact_report_no'
  | 'exact_barcode'
  | 'name_brand'
  | 'llm'
  | 'manual';

export type TrustTier = 'confirmed' | 'possible' | 'ops_only';

export interface ProductLinkCandidate {
  id: string;
  name: string;
  brandName?: string | null;
  manufacturerName?: string | null;
  barcode?: string | null;
  reportNo?: string | null;
}

export interface PlannedIssueLink {
  productId: string;
  issueExternalKey: string;
  issueId?: string;
  linkMethod: IssueLinkMethod;
  confidence: number;
  manufacturerMatched: boolean;
  trustTier: TrustTier;
  /** Push-eligible under KD23 (Confirmed methods only). */
  pushEligible: boolean;
  nameSimilarity?: number;
  note?: string;
}

export interface IssueSyncStats {
  processed: number;
  upsertedIssues: number;
  noopIssues: number;
  skipped: number;
  linkedProducts: number;
  confirmedLinks: number;
  possibleLinks: number;
  opsOnlyLinks: number;
  unlinked: number;
  enqueuedNotifications: number;
  enqueueSkipped: number;
}

export interface CatalogAdapter {
  source: SourceSystem;
  /**
   * Page through source records. Live network implementations only after Phase 0 exit.
   * Fixture adapters read local JSON / in-memory slices.
   */
  fetchPage(
    cursor: string | null,
  ): Promise<{ records: RawRecord[]; nextCursor: string | null }>;
  normalize(raw: RawRecord): NormalizedProduct | null;
}

export interface IssuesAdapter {
  source: SourceSystem;
  fetchPage(
    cursor: string | null,
  ): Promise<{ records: RawRecord[]; nextCursor: string | null }>;
  normalize(raw: RawRecord): NormalizedIssue | null;
}

/** Scalar columns owned by ingest on `products`. */
export interface ProductScalars {
  name: string;
  brandName?: string | null;
  manufacturerName?: string | null;
  barcode?: string | null;
  reportNo?: string | null;
  dailyDoseText?: string | null;
  howToTakeText?: string | null;
  timingText?: string | null;
  minIntervalHours?: number | null;
  form?: string | null;
  contentHash: string;
  dataCompleteness?: number;
  isSearchable?: boolean;
  isActive?: boolean;
}

export interface MergeDecision {
  action: 'create' | 'update' | 'noop';
  productId?: string;
  scalars: ProductScalars;
  /** Wipe-and-replace claims (authoritative source only). */
  wipeClaims: boolean;
  /** Insert claims only when product currently has zero claims. */
  fillEmptyClaims: boolean;
  claims: NormalizedClaim[];
  /** Remove missing ingredients (authoritative only). */
  wipeMissingIngredients: boolean;
  ingredients: NormalizedIngredient[];
  sourceLink: {
    sourceSystem: SourceSystem;
    externalKey: string;
    raw: Record<string, unknown>;
  };
  conflict?: string;
}

export interface IngestStats {
  processed: number;
  created: number;
  updated: number;
  noop: number;
  skipped: number;
  conflicts: number;
  claimsWiped: number;
  claimsFillEmpty: number;
  claimsRetained: number;
}
