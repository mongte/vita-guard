/**
 * Product merge policy (design § Product merge policy — normative).
 *
 * Lookup: source_link → barcode → report_no → create.
 *   Barcode is preferred over report_no so 1 report_no → N pack/barcode variants
 *   stay distinct (report_no is non-unique by default).
 * Scalars: source priority mfds_catalog > barcode_map > manual
 *   (includes isActive / isSearchable / dataCompleteness — lower priority fill-empty only).
 * Claims/ingredients wipe-replace ONLY for mfds_catalog.
 * Lower-priority sources: fill-empty claims only; never DELETE claims.
 * Ingredients: upsert by name_normalized; delete missing only if mfds_catalog.
 * Authoritative re-ingest with identical content_hash → action noop (still upsert source link;
 *   skip claim wipe rewrite noise; claims already match hash identity).
 */

import type {
  MergeDecision,
  NormalizedClaim,
  NormalizedIngredient,
  NormalizedProduct,
  ProductScalars,
  SourceSystem,
} from './types.ts';
import {
  CLAIMS_AUTHORITATIVE_SOURCES,
  SOURCE_PRIORITY,
} from './types.ts';

export interface ExistingProduct {
  id: string;
  scalars: ProductScalars;
  /** Highest-priority source already linked to this product. */
  highestSource: SourceSystem | null;
  claimCount: number;
  /** name_normalized → present */
  ingredientNames: Set<string>;
}

export interface LookupIndexes {
  bySourceLink: Map<string, string>; // `${source}|${externalKey}` → productId
  byReportNo: Map<string, string[]>; // reportNo → productIds (non-unique)
  byBarcode: Map<string, string>; // barcode → productId
  products: Map<string, ExistingProduct>;
}

export function sourceLinkKey(source: SourceSystem, externalKey: string): string {
  return `${source}|${externalKey}`;
}

export function nameNormalized(name: string): string {
  return name.trim().toLowerCase();
}

export function isClaimsAuthoritative(source: SourceSystem): boolean {
  return CLAIMS_AUTHORITATIVE_SOURCES.has(source);
}

/**
 * Merge scalar fields using source priority.
 * Lower priority must not overwrite higher-priority non-null scalars
 * unless the higher source is absent.
 */
export function mergeScalars(
  existing: ProductScalars | null,
  incoming: NormalizedProduct,
  existingHighestSource: SourceSystem | null,
  ingestSource: SourceSystem,
): ProductScalars {
  const incomingPriority = SOURCE_PRIORITY[ingestSource] ?? 0;
  const existingPriority = existingHighestSource
    ? (SOURCE_PRIORITY[existingHighestSource] ?? 0)
    : 0;

  const canOverwrite = !existing || incomingPriority >= existingPriority;

  const isEmptyScalar = (v: unknown): boolean =>
    v === undefined || v === null || v === '';

  const pick = <T>(
    key: keyof ProductScalars,
    incomingVal: T | undefined | null,
  ): T | null | undefined => {
    if (!existing) return incomingVal ?? null;
    const prev = existing[key];
    if (canOverwrite) {
      // Authoritative / equal-or-higher: overwrite with defined non-empty incoming;
      // keep prev if incoming is null/undefined/''. Booleans (incl. false) are non-empty.
      if (typeof incomingVal === 'boolean') return incomingVal;
      if (!isEmptyScalar(incomingVal)) return incomingVal;
      return prev as T | null | undefined;
    }
    // Lower priority: fill-empty only (never flip higher-priority isActive/isSearchable/etc.)
    if (isEmptyScalar(prev)) {
      return incomingVal ?? (prev as T | null | undefined);
    }
    return prev as T | null | undefined;
  };

  return {
    name: (pick('name', incoming.name) as string) || existing?.name || incoming.name,
    brandName: pick('brandName', incoming.brandName) as string | null | undefined,
    manufacturerName: pick(
      'manufacturerName',
      incoming.manufacturerName,
    ) as string | null | undefined,
    barcode: pick('barcode', incoming.barcode) as string | null | undefined,
    reportNo: pick('reportNo', incoming.reportNo) as string | null | undefined,
    dailyDoseText: pick(
      'dailyDoseText',
      incoming.dailyDoseText,
    ) as string | null | undefined,
    howToTakeText: pick(
      'howToTakeText',
      incoming.howToTakeText,
    ) as string | null | undefined,
    timingText: pick('timingText', incoming.timingText) as string | null | undefined,
    minIntervalHours: pick(
      'minIntervalHours',
      incoming.minIntervalHours,
    ) as number | null | undefined,
    form: pick('form', incoming.form) as string | null | undefined,
    contentHash: canOverwrite
      ? incoming.contentHash
      : existing!.contentHash === incoming.contentHash
        ? existing!.contentHash
        : // Lower priority: keep existing hash (secondary contentHash is not authoritative).
          (existing!.contentHash ?? incoming.contentHash),
    // Catalog visibility / quality flags follow same source priority as other scalars.
    dataCompleteness: (pick(
      'dataCompleteness',
      incoming.dataCompleteness,
    ) as number | null | undefined) ?? existing?.dataCompleteness ?? 0,
    isSearchable: (pick(
      'isSearchable',
      incoming.isSearchable,
    ) as boolean | null | undefined) ?? existing?.isSearchable ?? true,
    isActive: (pick(
      'isActive',
      incoming.isActive,
    ) as boolean | null | undefined) ?? existing?.isActive ?? true,
  };
}

export function decideClaimsPolicy(
  source: SourceSystem,
  existingClaimCount: number,
  claims: NormalizedClaim[],
): Pick<MergeDecision, 'wipeClaims' | 'fillEmptyClaims' | 'claims'> {
  if (isClaimsAuthoritative(source)) {
    return {
      wipeClaims: true,
      fillEmptyClaims: false,
      claims,
    };
  }
  // Non-authoritative: never DELETE. INSERT only if zero claims (fill-empty).
  if (existingClaimCount === 0 && claims.length > 0) {
    return {
      wipeClaims: false,
      fillEmptyClaims: true,
      claims,
    };
  }
  return {
    wipeClaims: false,
    fillEmptyClaims: false,
    claims: [], // retain existing; no claim writes
  };
}

export function decideIngredientsPolicy(
  source: SourceSystem,
  ingredients: NormalizedIngredient[],
): Pick<MergeDecision, 'wipeMissingIngredients' | 'ingredients'> {
  return {
    wipeMissingIngredients: isClaimsAuthoritative(source),
    ingredients,
  };
}

/**
 * Resolve product id by normative lookup order.
 * report_no is non-unique (1 report_no → N pack/barcode variants) — only treat as
 * a match when barcodes agree (or both lack barcode). Prefer barcode when present.
 */
export function lookupProductId(
  indexes: LookupIndexes,
  product: NormalizedProduct,
  source: SourceSystem,
): { productId: string | null; conflict?: string } {
  const linkKey = sourceLinkKey(source, product.externalKey);
  const byLink = indexes.bySourceLink.get(linkKey);
  if (byLink) return { productId: byLink };

  // Prefer barcode before ambiguous report_no so pack variants stay distinct.
  if (product.barcode) {
    const byBc = indexes.byBarcode.get(product.barcode);
    if (byBc) return { productId: byBc };
  }

  if (product.reportNo) {
    const ids = indexes.byReportNo.get(product.reportNo) ?? [];
    if (ids.length === 1) {
      const onlyId = ids[0]!;
      const existing = indexes.products.get(onlyId);
      const existingBc = existing?.scalars.barcode ?? null;
      const incomingBc = product.barcode ?? null;
      // Same report_no + different non-null barcodes → distinct products (fixtures:
      // report_no_shared_a / report_no_shared_b).
      if (
        existingBc &&
        incomingBc &&
        existingBc !== incomingBc
      ) {
        return { productId: null };
      }
      // Same report_no, no conflicting barcode → merge candidate
      if (!incomingBc || !existingBc || existingBc === incomingBc) {
        return { productId: onlyId };
      }
    }
    if (ids.length > 1) {
      if (product.barcode) {
        const byBc = indexes.byBarcode.get(product.barcode);
        if (byBc && ids.includes(byBc)) return { productId: byBc };
      }
      // No barcode disambiguation — do not invent a merge; create new + log conflict
      return {
        productId: null,
        conflict: `ambiguous_report_no:${product.reportNo}:n=${ids.length}`,
      };
    }
  }

  return { productId: null };
}

export function planMerge(
  product: NormalizedProduct,
  source: SourceSystem,
  indexes: LookupIndexes,
): MergeDecision {
  const { productId, conflict } = lookupProductId(indexes, product, source);
  const existing = productId ? indexes.products.get(productId) ?? null : null;

  if (conflict && !existing) {
    // Still allow create when report_no is ambiguous and no barcode match —
    // but record conflict for ingest_runs.stats.
  }

  const scalars = mergeScalars(
    existing?.scalars ?? null,
    product,
    existing?.highestSource ?? null,
    source,
  );

  // content_hash unchanged + existing → noop for scalar/claims write path still
  // upserts source link.
  const hashUnchanged =
    existing != null && existing.scalars.contentHash === product.contentHash;

  const claimPolicy = decideClaimsPolicy(
    source,
    existing?.claimCount ?? 0,
    product.claims,
  );
  const ingPolicy = decideIngredientsPolicy(source, product.ingredients);

  let action: MergeDecision['action'];
  if (!existing) {
    action = 'create';
  } else if (
    hashUnchanged &&
    claimPolicy.fillEmptyClaims &&
    claimPolicy.claims.length > 0
  ) {
    // Hash may match empty-claim product; still need claim inserts.
    action = 'update';
  } else if (hashUnchanged) {
    // Identical content_hash: noop for product body / claims rewrite.
    // Authoritative sources skip wipe-replace noise (claims already match hash identity).
    // Source link is still upserted by callers.
    action = 'noop';
  } else {
    action = 'update';
  }

  // Prefer incoming hash when we accept incoming content (create/update with priority).
  if (action !== 'noop' || !existing) {
    if (
      !existing ||
      (SOURCE_PRIORITY[source] ?? 0) >=
        (existing.highestSource
          ? SOURCE_PRIORITY[existing.highestSource] ?? 0
          : 0)
    ) {
      scalars.contentHash = product.contentHash;
    }
  }

  // Noop: do not emit wipe/fill claim writes (source link only).
  const wipeClaims = action !== 'noop' && claimPolicy.wipeClaims;
  const fillEmptyClaims = action !== 'noop' && claimPolicy.fillEmptyClaims;
  const claims =
    action === 'noop' ? [] : claimPolicy.claims;
  const wipeMissingIngredients =
    action !== 'noop' && ingPolicy.wipeMissingIngredients;

  return {
    action,
    productId: existing?.id,
    scalars,
    wipeClaims,
    fillEmptyClaims,
    claims,
    wipeMissingIngredients,
    ingredients: action === 'noop' ? [] : ingPolicy.ingredients,
    sourceLink: {
      sourceSystem: source,
      externalKey: product.externalKey,
      raw: product.raw,
    },
    conflict,
  };
}

/**
 * Apply a merge decision into in-memory indexes (for offline seed / dry-run).
 * Returns the product id used.
 */
export function applyMergeInMemory(
  decision: MergeDecision,
  product: NormalizedProduct,
  source: SourceSystem,
  indexes: LookupIndexes,
  newId: () => string,
): string {
  let id = decision.productId;
  if (!id) {
    id = product.id ?? newId();
    indexes.products.set(id, {
      id,
      scalars: decision.scalars,
      highestSource: source,
      claimCount: 0,
      ingredientNames: new Set(),
    });
  }

  const existing = indexes.products.get(id)!;
  const prevPriority = existing.highestSource
    ? SOURCE_PRIORITY[existing.highestSource] ?? 0
    : 0;
  const nextPriority = SOURCE_PRIORITY[source] ?? 0;
  if (nextPriority >= prevPriority) {
    existing.highestSource = source;
  }

  if (decision.action === 'create' || decision.action === 'update') {
    existing.scalars = decision.scalars;

    if (decision.wipeClaims) {
      existing.claimCount = decision.claims.length;
    } else if (decision.fillEmptyClaims) {
      existing.claimCount = decision.claims.length;
    }

    if (decision.wipeMissingIngredients) {
      existing.ingredientNames = new Set(
        decision.ingredients.map((i) => nameNormalized(i.name)),
      );
    } else {
      for (const ing of decision.ingredients) {
        existing.ingredientNames.add(nameNormalized(ing.name));
      }
    }
  }

  indexes.bySourceLink.set(
    sourceLinkKey(source, product.externalKey),
    id,
  );
  if (existing.scalars.reportNo) {
    const list = indexes.byReportNo.get(existing.scalars.reportNo) ?? [];
    if (!list.includes(id)) list.push(id);
    indexes.byReportNo.set(existing.scalars.reportNo, list);
  }
  if (existing.scalars.barcode) {
    indexes.byBarcode.set(existing.scalars.barcode, id);
  }

  return id;
}

export function emptyIndexes(): LookupIndexes {
  return {
    bySourceLink: new Map(),
    byReportNo: new Map(),
    byBarcode: new Map(),
    products: new Map(),
  };
}
