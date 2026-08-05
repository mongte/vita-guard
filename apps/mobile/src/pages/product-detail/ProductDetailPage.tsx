import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ProductApiError,
  type DataSource,
  type ProductClaim,
  type ProductCore,
} from '@/entities/product';
import {
  resolveProductDetailEnrichment,
  type ConsumerSegment,
  type ProductNarrative,
} from '@/entities/product/ingredient-edu';
import { ConfirmProductSheet } from '@/features/product-confirm';
import {
  resolveInitialView,
  useProductDetail,
  type ProductViewMode,
} from '@/features/product-detail';
import { peekSwapIntent } from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { TrustBadges } from '@/widgets/trust-badge';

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
 * Product card: identity, dose/timing, claims, ingredients, Trust tiers.
 * Confirm sheet → insert user_stack_items (or swap) with started_at + interval (PR6).
 *
 * PR-V1: sticky CTA footer + view-mode plumbing (segment UI deferred to PR-V2).
 * Mode changes (PR-V2): call setViewMode → router.setParams({ view }) → re-resolve.
 */
export function ProductDetailPage({
  productId,
  highlightIssueId,
  viewParam,
  fromParam: _fromParam,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch } = useProductDetail(productId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [swapActive, setSwapActive] = useState(() => Boolean(peekSwapIntent()));

  // Derived from route; PR-V2 segment uses setViewMode → setParams → re-render.
  const viewMode = resolveInitialView({
    viewParam,
    issueId: highlightIssueId,
  });

  /** URL-backed mode switch (plumbing for ProductViewSegment in PR-V2). */
  const setViewMode = useCallback(
    (next: ProductViewMode) => {
      router.setParams({ view: next });
    },
    [router],
  );

  const scrollRef = useRef<ScrollView>(null);

  // KD-V14: reset scroll on mode/product change (ScrollView key remounts too).
  // setViewMode is intentional plumbing for PR-V2 segment (setParams); listed so it stays live.
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [viewMode, productId, setViewMode]);

  useFocusEffect(
    useCallback(() => {
      setSwapActive(Boolean(peekSwapIntent()));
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
  const translationPending =
    p.translation_status === 'pending' || p.translation_status === 'partial';
  const isThin =
    (p.data_completeness != null && p.data_completeness < 60) ||
    (!p.daily_dose_text?.trim() &&
      data.ingredients.length === 0 &&
      functionalClaims.length === 0);

  const footerPadBottom = Math.max(insets.bottom, 12);

  return (
    <View style={styles.root} lightColor="transparent" darkColor="transparent">
      <ScrollView
        ref={scrollRef}
        key={`${productId}-${viewMode}`}
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: 24 }]}
      >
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

        {/* KD-V17: thin banner before hero (both modes; segment deferred) */}
        {isThin ? (
          <View
            style={[styles.thinBanner, { borderColor: palette.border, backgroundColor: palette.card }]}
            lightColor={palette.card}
            darkColor={palette.card}
          >
            <Text style={[styles.thinTitle, { color: palette.danger }]}>
              {ko.product.thinCatalogTitle}
            </Text>
            <Text style={[styles.thinBody, { color: palette.muted }]}>
              {ko.product.thinCatalogBody}
            </Text>
          </View>
        ) : null}

        <SegmentChipRow segments={segments} palette={palette} />

        {narrative ? (
          <HeroNarrativeBlock narrative={narrative} palette={palette} />
        ) : null}

        <DataSourceBadges
          sources={data.data_sources ?? []}
          claims={data.claims}
          palette={palette}
        />

        <IdentityCard product={p} palette={palette} />

        <Section title={ko.product.doseTiming}>
          <MetaRow label={ko.product.dailyDose} value={p.daily_dose_text} muted={palette.muted} />
          <MetaRow label={ko.product.howToTake} value={p.how_to_take_text} muted={palette.muted} />
          <MetaRow label={ko.product.timing} value={p.timing_text} muted={palette.muted} />
          <MetaRow
            label={ko.product.minInterval}
            value={
              p.min_interval_hours != null
                ? ko.product.minIntervalValue(p.min_interval_hours)
                : null
            }
            muted={palette.muted}
          />
          {p.form?.trim() ? (
            <MetaRow
              label={ko.product.form}
              value={ko.product.formLabel(p.form)}
              muted={palette.muted}
            />
          ) : null}
        </Section>

        {/* product_type section: skip when hero already shows the type line (anti-duplication KD-S19) */}
        {productTypes.length > 0 && !narrative ? (
          <Section title={ko.product.productType}>
            {productTypes.map((t, i) => (
              <Text key={`pt-${i}`} style={[styles.eduText, { color: palette.muted }]}>
                {t}
              </Text>
            ))}
          </Section>
        ) : null}

        {eduCards.length > 0 ? (
          <Section title={ko.product.ingredientEdu}>
            <Text style={[styles.eduDisclaimer, { color: palette.muted }]}>
              {ko.product.ingredientEduDisclaimer}
            </Text>
            {eduCards.map((card, i) => (
              <View
                key={`edu-${card.nameKo}-${i}`}
                style={[styles.eduCard, { borderColor: palette.border }]}
                lightColor={palette.card}
                darkColor={palette.card}
              >
                {card.source === 'profile' ? (
                  <Text style={styles.eduName}>{card.nameKo}</Text>
                ) : null}
                <Text style={styles.eduText}>{card.summaryKo}</Text>
                {card.related?.length ? (
                  <Text style={[styles.eduRelated, { color: palette.muted }]}>
                    관련: {card.related.join(' · ')}
                  </Text>
                ) : null}
              </View>
            ))}
          </Section>
        ) : null}

        <Section title={ko.product.claims}>
          {functionalClaims.length === 0 ? (
            <Text style={[styles.empty, { color: palette.muted }]}>
              {isOverseas ? ko.product.noMfdsClaimsOverseas : ko.product.noClaims}
            </Text>
          ) : (
            functionalClaims.map((c, i) => (
              <View
                key={`${c.claim_text}-${i}`}
                style={[styles.claimRow, { borderColor: palette.border }]}
                lightColor={palette.card}
                darkColor={palette.card}
              >
                <Text style={styles.claimText}>{c.claim_text}</Text>
                {c.source_system ? (
                  <Text style={[styles.source, { color: palette.muted }]}>
                    {ko.product.source}: {c.source_system}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </Section>

        <Section title={ko.product.ingredients}>
          {data.ingredients.length === 0 ? (
            <Text style={[styles.empty, { color: palette.muted }]}>
              {ko.product.noIngredients}
            </Text>
          ) : (
            data.ingredients.map((ing, i) => (
              <View
                key={`${ing.name}-${i}`}
                style={styles.ingRow}
                lightColor="transparent"
                darkColor="transparent"
              >
                <Text style={styles.ingName}>
                  {ing.is_primary ? '• ' : ''}
                  {ing.name}
                </Text>
                <Text style={[styles.ingAmount, { color: palette.muted }]}>
                  {ing.amount_text?.trim() ||
                    (ing.amount_value != null
                      ? `${ing.amount_value}${ing.amount_unit ?? ''}`
                      : '—')}
                </Text>
              </View>
            ))
          )}
        </Section>

        <TrustBadges
          confirmed={data.active_issues_confirmed}
          possible={data.active_issues_possible}
          highlightIssueId={highlightIssueId}
        />

        {successMsg ? (
          <Text style={[styles.success, { color: palette.tint }]}>{successMsg}</Text>
        ) : null}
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

/** Consumer segment chips near title; pregnancy chip always has adjacent disclaimer (KD-S18). */
function SegmentChipRow({
  segments,
  palette,
}: {
  segments: ConsumerSegment[];
  palette: (typeof Colors)['light'];
}) {
  if (segments.length === 0) return null;
  // Local invariant: chip present ⇔ strengthened disclaimer (do not accept external flag).
  const hasPregnancySegment = segments.some((s) => s.id === 'pregnancy_interest');
  return (
    <View style={styles.segmentBlock} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.segmentTitle, { color: palette.muted }]}>
        {ko.product.segmentsTitle}
      </Text>
      <View style={styles.segmentChipRow} lightColor="transparent" darkColor="transparent">
        {segments.map((seg) => {
          const isPregnancy = seg.id === 'pregnancy_interest';
          return (
            <View
              key={seg.id}
              style={[
                styles.segmentChip,
                {
                  borderColor: isPregnancy ? palette.danger : palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            >
              <Text
                style={[
                  styles.segmentChipText,
                  { color: isPregnancy ? palette.danger : palette.text },
                ]}
              >
                {seg.label_ko}
              </Text>
              {isPregnancy ? (
                <Text style={[styles.segmentChipHint, { color: palette.muted }]}>
                  {ko.product.segmentPregnancyChipHint}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {hasPregnancySegment ? (
        <Text style={[styles.segmentPregnancyDisclaimer, { color: palette.danger }]}>
          {ko.product.segmentPregnancyDisclaimer}
        </Text>
      ) : null}
      <Text style={[styles.segmentDisclaimer, { color: palette.muted }]}>
        {ko.product.segmentDisclaimer}
      </Text>
    </View>
  );
}

function HeroNarrativeBlock({
  narrative,
  palette,
}: {
  narrative: ProductNarrative;
  palette: (typeof Colors)['light'];
}) {
  return (
    <View
      style={[styles.heroCard, { borderColor: palette.border, backgroundColor: palette.card }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <Text style={styles.heroText}>{narrative.summary_ko}</Text>
      {narrative.attribution ? (
        <View
          style={[styles.heroAttrChip, { borderColor: palette.border }]}
          lightColor="transparent"
          darkColor="transparent"
        >
          <Text style={[styles.heroAttrText, { color: palette.muted }]}>
            {narrative.attribution}
          </Text>
        </View>
      ) : null}
      {narrative.nonFunctionalNote ? (
        <Text style={[styles.heroNonFunctionalNote, { color: palette.muted }]}>
          {narrative.nonFunctionalNote}
        </Text>
      ) : null}
    </View>
  );
}

function IdentityCard({
  product,
  palette,
}: {
  product: ProductCore;
  palette: (typeof Colors)['light'];
}) {
  return (
    <View
      style={[styles.card, { borderColor: palette.border }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <MetaRow label={ko.confirm.barcode} value={product.barcode} muted={palette.muted} />
      <MetaRow label={ko.confirm.reportNo} value={product.report_no} muted={palette.muted} />
      {product.brand_name?.trim() ? (
        <MetaRow label={ko.confirm.brand} value={product.brand_name} muted={palette.muted} />
      ) : null}
    </View>
  );
}

/** ODbL / catalog provenance badges (Open Food Facts, MFDS, …). */
function DataSourceBadges({
  sources,
  claims,
  palette,
}: {
  sources: DataSource[];
  claims: ProductClaim[];
  palette: (typeof Colors)['light'];
}) {
  const systems = new Set<string>();
  for (const s of sources) {
    if (s.source_system) systems.add(s.source_system);
  }
  for (const c of claims) {
    if (c.source_system) systems.add(c.source_system);
  }
  if (systems.size === 0) return null;

  const labels: string[] = [];
  if (systems.has('open_food_facts')) {
    labels.push(ko.product.sourceOpenFoodFactsShort);
  }
  if (systems.has('nih_dsld')) {
    labels.push(ko.product.sourceNihDsldShort);
  }
  if (
    systems.has('mfds_catalog') ||
    systems.has('barcode_map') ||
    systems.has('mfds_issues')
  ) {
    labels.push(ko.product.sourceMfds);
  }
  if (systems.has('manual')) {
    labels.push(ko.product.sourceManual);
  }
  for (const s of systems) {
    if (
      ![
        'open_food_facts',
        'nih_dsld',
        'mfds_catalog',
        'barcode_map',
        'mfds_issues',
        'manual',
      ].includes(s)
    ) {
      labels.push(ko.product.sourceGeneric(s));
    }
  }
  if (labels.length === 0) return null;

  return (
    <View style={styles.badgeRow} lightColor="transparent" darkColor="transparent">
      {labels.map((label) => (
        <View
          key={label}
          style={[
            styles.badge,
            {
              borderColor: palette.border,
              backgroundColor: palette.card,
            },
          ]}
        >
          <Text style={[styles.badgeText, { color: palette.muted }]}>{label}</Text>
        </View>
      ))}
      {systems.has('open_food_facts') ? (
        <Text style={[styles.odblNote, { color: palette.muted }]}>
          {ko.product.sourceOpenFoodFacts}
        </Text>
      ) : null}
      {systems.has('nih_dsld') ? (
        <Text style={[styles.odblNote, { color: palette.muted }]}>
          {ko.product.sourceNihDsld}
        </Text>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section} lightColor="transparent" darkColor="transparent">
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function MetaRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: string | null | undefined;
  muted: string;
}) {
  const display = value?.trim() ? value : ko.confirm.notAvailable;
  const empty = !value?.trim();
  return (
    <View style={styles.metaRow} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.metaLabel, { color: muted }]}>{label}</Text>
      <Text style={[styles.metaValue, empty && { color: muted }]}>{display}</Text>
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
  segmentBlock: {
    gap: 8,
    marginTop: 4,
  },
  segmentTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  segmentChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  segmentChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 2,
  },
  segmentChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentChipHint: {
    fontSize: 10,
    fontWeight: '500',
  },
  segmentPregnancyDisclaimer: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  segmentDisclaimer: {
    fontSize: 11,
    lineHeight: 15,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  heroText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  heroAttrChip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroAttrText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroNonFunctionalNote: {
    fontSize: 11,
    lineHeight: 15,
  },
  thinBanner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
    gap: 6,
  },
  thinTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  thinBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  eduDisclaimer: {
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 8,
  },
  eduCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    gap: 4,
  },
  eduName: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  eduText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 6,
  },
  eduRelated: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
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
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  odblNote: {
    fontSize: 11,
    lineHeight: 15,
    flexBasis: '100%',
  },
  scroll: {
    padding: 20,
    gap: 16,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
  },
  manufacturer: {
    fontSize: 14,
    marginTop: -8,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  metaRow: {
    gap: 2,
    paddingVertical: 2,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaValue: {
    fontSize: 14,
    lineHeight: 20,
  },
  empty: {
    fontSize: 13,
  },
  claimRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  claimText: {
    fontSize: 14,
    lineHeight: 20,
  },
  source: {
    fontSize: 11,
  },
  ingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  ingName: {
    flex: 1,
    fontSize: 14,
  },
  ingAmount: {
    fontSize: 13,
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
  success: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
});
