import { StyleSheet } from 'react-native';

import type {
  DataSource,
  EduCard,
  ProductClaim,
  ProductCore,
  ProductIngredient,
  ProductNarrative,
  TrustIssue,
  ConsumerSegment,
} from '@/entities/product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { TrustBadges } from '@/widgets/trust-badge';

import {
  DataSourceBadges,
  HeroNarrativeBlock,
  IdentityCard,
  MetaRow,
  Section,
  SegmentChipRow,
} from './sections';

type Palette = (typeof Colors)['light'];

export type ProductDetailBodyProps = {
  product: ProductCore;
  ingredients: ProductIngredient[];
  claims: ProductClaim[];
  dataSources: DataSource[];
  confirmed: TrustIssue[];
  possible: TrustIssue[];
  segments: ConsumerSegment[];
  narrative: ProductNarrative | null;
  productTypes: string[];
  eduCards: EduCard[];
  /** Pre-filtered functional claims (excludes attribution / product_type / ingredient_edu / OFF). */
  functionalClaims: ProductClaim[];
  isThin: boolean;
  isOverseas: boolean;
  highlightIssueId?: string;
  /** Legacy / rare toast if stack navigation fails after confirm (KD-S21). */
  successMsg?: string | null;
  palette: Palette;
};

/**
 * Full detail scroll body (current product detail IA).
 * Thin banner before hero (KD-V17). Sticky CTA lives on page chrome, not here.
 * PR-V2a extract — behavior parity with pre-split monolith.
 */
export function ProductDetailBody({
  product: p,
  ingredients,
  claims,
  dataSources,
  confirmed,
  possible,
  segments,
  narrative,
  productTypes,
  eduCards,
  functionalClaims,
  isThin,
  isOverseas,
  highlightIssueId,
  successMsg,
  palette,
}: ProductDetailBodyProps) {
  const translationPending =
    p.translation_status === 'pending' || p.translation_status === 'partial';

  return (
    <>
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

      {narrative ? <HeroNarrativeBlock narrative={narrative} palette={palette} /> : null}

      <DataSourceBadges
        sources={dataSources}
        claims={claims}
        palette={palette}
        variant="full"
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
        {ingredients.length === 0 ? (
          <Text style={[styles.empty, { color: palette.muted }]}>
            {ko.product.noIngredients}
          </Text>
        ) : (
          ingredients.map((ing, i) => (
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
        confirmed={confirmed}
        possible={possible}
        highlightIssueId={highlightIssueId}
      />

      {successMsg ? (
        <Text style={[styles.success, { color: palette.tint }]}>{successMsg}</Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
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
  name: {
    fontSize: 22,
    fontWeight: '700',
  },
  manufacturer: {
    fontSize: 14,
    marginTop: -8,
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
  success: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
