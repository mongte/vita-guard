import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProductApiError } from '@/entities/product';
import { resolveProductDetailEnrichment } from '@/entities/product/ingredient-edu';
import { ConfirmProductSheet } from '@/features/product-confirm';
import {
  parseFromParam,
  resolveInitialView,
  useProductDetail,
  type ProductViewMode,
} from '@/features/product-detail';
import { peekSwapIntent } from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { productFunnel } from '@/shared/observability';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

import { ProductDetailBody } from './ProductDetailBody';
import { ProductSummaryBody } from './ProductSummaryBody';
import { ProductViewSegment } from './ProductViewSegment';

type Props = {
  productId: string;
  /** From Trust push deep link ?issueId= */
  highlightIssueId?: string;
  /** ?view=summary|detail (expo-router may pass string[]) */
  viewParam?: string | string[] | null;
  /** ?from=scan|search|push|link — analytics only (PR-V3) */
  fromParam?: string | string[] | null;
};

/**
 * Product card: identity chrome + 요약|상세 dual body + sticky CTA.
 * Confirm sheet → insert user_stack_items (or swap) with started_at + interval.
 *
 * PR-V2b: ProductViewSegment + ProductSummaryBody (dual presentation).
 * Mode changes: setViewMode → router.setParams({ view }) → re-resolve + scroll reset.
 * PR-V3: productFunnel entry/toggle (from query + issueId → push).
 */
export function ProductDetailPage({
  productId,
  highlightIssueId,
  viewParam,
  fromParam,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch } = useProductDetail(productId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [swapActive, setSwapActive] = useState(() => Boolean(peekSwapIntent()));

  const viewMode = resolveInitialView({
    viewParam,
    issueId: highlightIssueId,
  });

  /** Analytics entry: explicit ?from=, else issueId → push, else unknown. */
  const entryFrom = (() => {
    const parsed = parseFromParam(fromParam);
    if (parsed !== 'unknown') return parsed;
    if (highlightIssueId?.trim()) return 'push' as const;
    return 'unknown' as const;
  })();

  const hasIssueId = Boolean(highlightIssueId?.trim());

  /** URL-backed mode switch for ProductViewSegment. */
  const setViewMode = useCallback(
    (next: ProductViewMode) => {
      if (next !== viewMode) {
        productFunnel.viewModeToggle({ from_mode: viewMode, to_mode: next });
      }
      router.setParams({ view: next });
    },
    [router, viewMode],
  );

  const scrollRef = useRef<ScrollView>(null);
  /** Fire product_view_mode_impression once per product focus session. */
  const impressedProductRef = useRef<string | null>(null);

  // KD-V14: reset scroll on mode/product change (ScrollView key remounts too).
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [viewMode, productId, setViewMode]);

  // PR-V3: entry impression when catalog data is ready (not on mode toggle).
  useEffect(() => {
    if (!data?.product) return;
    if (impressedProductRef.current === productId) return;
    impressedProductRef.current = productId;
    productFunnel.viewModeImpression({
      mode: viewMode,
      from: entryFrom,
      has_issue_id: hasIssueId,
    });
  }, [data?.product, productId, viewMode, entryFrom, hasIssueId]);

  useFocusEffect(
    useCallback(() => {
      setSwapActive(Boolean(peekSwapIntent()));
      return () => {
        // Allow re-impression when leaving and re-entering product.
        impressedProductRef.current = null;
      };
    }, []),
  );

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.tint} size="large" />
        <Text style={[styles.status, { color: palette.muted }]}>{ko.common.loading}</Text>
      </View>
    );
  }

  if (isError) {
    const msg =
      error instanceof ProductApiError && error.code === 'rate_limit'
        ? ko.search.rateLimited
        : error instanceof ProductApiError && error.code === 'not_configured'
          ? ko.auth.notConfigured
          : ko.product.error;
    return (
      <View style={styles.center}>
        <Text style={[styles.status, { color: palette.danger }]}>{msg}</Text>
        <Pressable
          style={[styles.retry, { borderColor: palette.border }]}
          onPress={() => void refetch()}
        >
          <Text style={{ fontWeight: '600' }}>{ko.common.retry}</Text>
        </Pressable>
      </View>
    );
  }

  if (!data?.product) {
    return (
      <View style={styles.center}>
        <Text style={[styles.status, { color: palette.muted }]}>{ko.product.notFound}</Text>
      </View>
    );
  }

  const p = data.product;
  const isOverseas =
    (data.data_sources ?? []).some((s) => s.source_system === 'open_food_facts') ||
    data.claims.some((c) => c.source_system === 'open_food_facts');
  const enrichment = resolveProductDetailEnrichment({
    product: p,
    ingredientNames: data.ingredients.map((i) => i.name),
    claims: data.claims,
  });
  const productTypes = enrichment.productTypes;
  const eduCards = enrichment.eduCards;
  const segments = enrichment.segments;
  const narrative = enrichment.narrative;
  const functionalClaims = data.claims.filter(
    (c) =>
      c.claim_code !== 'attribution' &&
      c.claim_code !== 'product_type' &&
      c.claim_code !== 'ingredient_edu' &&
      c.source_system !== 'open_food_facts',
  );
  const isThin =
    (p.data_completeness != null && p.data_completeness < 60) ||
    (!p.daily_dose_text?.trim() &&
      data.ingredients.length === 0 &&
      functionalClaims.length === 0);

  const footerPadBottom = Math.max(insets.bottom, 12);
  const translationPending =
    p.translation_status === 'pending' || p.translation_status === 'partial';
  const confirmed = data.active_issues_confirmed;
  const possible = data.active_issues_possible;

  return (
    <View style={styles.root} lightColor="transparent" darkColor="transparent">
      <ScrollView
        ref={scrollRef}
        key={`${productId}-${viewMode}`}
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: 24 }]}
      >
        {/* Always-visible identity header (both modes) */}
        <Text style={styles.name}>{p.name}</Text>
        {translationPending ? (
          <Text style={[styles.translationChip, { color: palette.muted }]}>
            {p.translation_status === 'partial'
              ? ko.product.translationPartial
              : ko.product.translationPending}
          </Text>
        ) : null}
        {p.name_original?.trim() && p.name_original.trim() !== p.name.trim() ? (
          <Text style={[styles.nameOriginal, { color: palette.muted }]}>
            {ko.product.nameOriginal}: {p.name_original}
          </Text>
        ) : null}
        <Text style={[styles.manufacturer, { color: palette.muted }]}>
          {p.manufacturer_name?.trim() ||
            p.brand_name?.trim() ||
            ko.search.unknownManufacturer}
        </Text>

        {/* KD-V2: segment visible now that dual body ships */}
        <ProductViewSegment
          value={viewMode}
          onChange={setViewMode}
          palette={palette}
        />

        {viewMode === 'summary' ? (
          <ProductSummaryBody
            product={p}
            ingredients={data.ingredients}
            claims={data.claims}
            dataSources={data.data_sources ?? []}
            confirmed={confirmed}
            possible={possible}
            segments={segments}
            narrative={narrative}
            functionalClaims={functionalClaims}
            isThin={isThin}
            isOverseas={isOverseas}
            highlightIssueId={highlightIssueId}
            palette={palette}
            onOpenDetail={() => setViewMode('detail')}
          />
        ) : (
          <ProductDetailBody
            product={p}
            ingredients={data.ingredients}
            claims={data.claims}
            dataSources={data.data_sources ?? []}
            confirmed={confirmed}
            possible={possible}
            segments={segments}
            narrative={narrative}
            productTypes={productTypes}
            eduCards={eduCards}
            functionalClaims={functionalClaims}
            isThin={isThin}
            isOverseas={isOverseas}
            highlightIssueId={highlightIssueId}
            successMsg={successMsg}
            palette={palette}
          />
        )}
      </ScrollView>

      {/* Sticky page footer CTA + legal (KD-V9); safe-area for home indicator */}
      <View
        style={[
          styles.stickyFooter,
          {
            borderTopColor: palette.border,
            backgroundColor: palette.card,
            paddingBottom: footerPadBottom,
          },
        ]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Pressable
          style={[styles.cta, { backgroundColor: palette.tint }]}
          onPress={() => {
            setSuccessMsg(null);
            setConfirmOpen(true);
          }}
        >
          <Text style={styles.ctaText}>
            {swapActive ? ko.product.swapToStack : ko.product.addToStack}
          </Text>
        </Pressable>
        <Text style={[styles.disclaimer, { color: palette.muted }]}>
          {ko.legal.disclaimerShort}
        </Text>
      </View>

      <ConfirmProductSheet
        visible={confirmOpen}
        candidate={{
          product_id: p.id,
          name: p.name,
          brand_name: p.brand_name,
          manufacturer_name: p.manufacturer_name,
          barcode: p.barcode,
          report_no: p.report_no,
          min_interval_hours: p.min_interval_hours,
          timing_text: p.timing_text,
          daily_dose_text: p.daily_dose_text,
          how_to_take_text: p.how_to_take_text,
        }}
        onClose={() => {
          setConfirmOpen(false);
          setSwapActive(Boolean(peekSwapIntent()));
        }}
        onSuccess={({ mode, alarmsDisabled }) => {
          const toastKey =
            mode === 'swap'
              ? alarmsDisabled
                ? 'swap_quiet'
                : 'swap'
              : alarmsDisabled
                ? 'add_quiet'
                : 'add';
          setSuccessMsg(
            mode === 'swap'
              ? alarmsDisabled
                ? ko.stack.swapSuccessQuiet
                : ko.stack.swapSuccess
              : alarmsDisabled
                ? ko.stack.addSuccess
                : ko.stack.addSuccessWithAlarm,
          );
          setSwapActive(Boolean(peekSwapIntent()));
          // KD-S21: schedule already set on confirm step 2 — stack tab + toast, no forced ?edit=
          router.replace(`/(tabs)/stack?toast=${toastKey}` as Href);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollFlex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  status: {
    fontSize: 14,
    textAlign: 'center',
  },
  retry: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  scroll: {
    padding: 20,
    gap: 16,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
  },
  translationChip: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  nameOriginal: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  manufacturer: {
    fontSize: 14,
    marginTop: -8,
  },
  stickyFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8,
  },
  cta: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 16,
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
});
