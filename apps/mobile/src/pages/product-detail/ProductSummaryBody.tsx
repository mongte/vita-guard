import { Pressable, StyleSheet } from 'react-native';

import type {
  DataSource,
  ProductClaim,
  ProductCore,
  ProductIngredient,
  ProductNarrative,
  TrustIssue,
  ConsumerSegment,
} from '@/entities/product';
import { composeDoseTimingGist } from '@/entities/product/narrative';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { TrustPills } from '@/widgets/trust-badge';

import {
  DataSourceBadges,
  HeroNarrativeBlock,
  MetaRow,
  Section,
  SegmentChipRow,
} from './sections';

type Palette = (typeof Colors)['light'];

const INGREDIENT_TEASER_LIMIT = 5;
const CLAIMS_TEASER_LIMIT = 2;

export type ProductSummaryBodyProps = {
  product: ProductCore;
  ingredients: ProductIngredient[];
  claims: ProductClaim[];
  dataSources: DataSource[];
  confirmed: TrustIssue[];
  possible: TrustIssue[];
  segments: ConsumerSegment[];
  narrative: ProductNarrative | null;
  functionalClaims: ProductClaim[];
  isThin: boolean;
  isOverseas: boolean;
  /** When set while on summary, optional one-liner to switch to detail. */
  highlightIssueId?: string;
  palette: Palette;
  onOpenDetail: () => void;
};

/**
 * Scannable summary density (KD-V7 / KD-V8 / KD-V16 / KD-V17 / KD-V19 / KD-V24).
 * Omits full identity, full edu/claims/ingredients, long ODbL, dose MetaRows when hero present.
 */
export function ProductSummaryBody({
  product: p,
  ingredients,
  claims,
  dataSources,
  confirmed,
  possible,
  segments,
  narrative,
  functionalClaims,
  isThin,
  isOverseas,
  highlightIssueId,
  palette,
  onOpenDetail,
}: ProductSummaryBodyProps) {
  const hasTrustIssues = confirmed.length > 0 || possible.length > 0;
  const teaserIngredients = ingredients.slice(0, INGREDIENT_TEASER_LIMIT);
  const moreIngredientCount = Math.max(0, ingredients.length - INGREDIENT_TEASER_LIMIT);
  const teaserClaims = functionalClaims.slice(0, CLAIMS_TEASER_LIMIT);
  const moreClaimsCount = Math.max(0, functionalClaims.length - CLAIMS_TEASER_LIMIT);

  return (
    <>
      {/* KD-V17: thin banner before hero */}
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

      {/* KD-V16 Option A: hero when present; dose MetaRows / gist only if !narrative */}
      {narrative ? (
        <HeroNarrativeBlock narrative={narrative} palette={palette} />
      ) : (
        <DoseFallback product={p} palette={palette} />
      )}

      {/* KD-V19 / OQ6: TrustPills early; muted 이슈 없음 when empty */}
      <View style={styles.trustBlock} lightColor="transparent" darkColor="transparent">
        {hasTrustIssues ? (
          <>
            <TrustPills confirmed={confirmed} possible={possible} />
            {confirmed.length > 0 ? (
              <Pressable
                onPress={onOpenDetail}
                accessibilityRole="button"
                accessibilityLabel={ko.product.summaryOpenDetail}
                hitSlop={8}
              >
                <Text style={[styles.openDetailLink, { color: palette.tint }]}>
                  {ko.product.summaryOpenDetail}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <Text style={[styles.trustNone, { color: palette.muted }]}>
            {ko.product.summaryTrustNone}
          </Text>
        )}
        {highlightIssueId?.trim() ? (
          <Pressable
            onPress={onOpenDetail}
            accessibilityRole="button"
            accessibilityLabel={ko.product.issueHighlightInDetail}
            hitSlop={8}
          >
            <Text style={[styles.openDetailLink, { color: palette.tint }]}>
              {ko.product.issueHighlightInDetail}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <DataSourceBadges
        sources={dataSources}
        claims={claims}
        palette={palette}
        variant="compact"
      />

      {/* KD-V24 / OQ2: first 5 by list order + 외 N개 */}
      <Section title={ko.product.ingredients}>
        {ingredients.length === 0 ? (
          <Text style={[styles.empty, { color: palette.muted }]}>
            {ko.product.noIngredients}
          </Text>
        ) : (
          <>
            {teaserIngredients.map((ing, i) => (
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
            ))}
            {moreIngredientCount > 0 ? (
              <Pressable
                onPress={onOpenDetail}
                accessibilityRole="button"
                accessibilityLabel={ko.product.summaryIngredientsMore(moreIngredientCount)}
                hitSlop={8}
              >
                <Text style={[styles.moreLink, { color: palette.tint }]}>
                  {ko.product.summaryIngredientsMore(moreIngredientCount)}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </Section>

      <Section title={ko.product.claims}>
        {functionalClaims.length === 0 ? (
          <Text style={[styles.empty, { color: palette.muted }]}>
            {isOverseas ? ko.product.noMfdsClaimsOverseas : ko.product.noClaims}
          </Text>
        ) : (
          <>
            {teaserClaims.map((c, i) => (
              <Text
                key={`${c.claim_text}-${i}`}
                style={[styles.claimTeaser, { color: palette.text }]}
                numberOfLines={2}
              >
                {c.claim_text}
              </Text>
            ))}
            {moreClaimsCount > 0 ? (
              <Pressable
                onPress={onOpenDetail}
                accessibilityRole="button"
                accessibilityLabel={ko.product.summaryClaimsMore(functionalClaims.length)}
                hitSlop={8}
              >
                <Text style={[styles.moreLink, { color: palette.tint }]}>
                  {ko.product.summaryClaimsMore(functionalClaims.length)}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </Section>

      <Pressable
        style={[styles.openDetailBtn, { borderColor: palette.border }]}
        onPress={onOpenDetail}
        accessibilityRole="button"
        accessibilityLabel={ko.product.summaryOpenDetail}
      >
        <Text style={[styles.openDetailBtnText, { color: palette.tint }]}>
          {ko.product.summaryOpenDetail}
        </Text>
      </Pressable>
    </>
  );
}

/** KD-V16: dose fallback when hero narrative is absent — MetaRows or composeDoseTimingGist. */
function DoseFallback({
  product: p,
  palette,
}: {
  product: ProductCore;
  palette: Palette;
}) {
  const hasDaily = Boolean(p.daily_dose_text?.trim());
  const hasTiming = Boolean(p.timing_text?.trim());
  const hasHow = Boolean(p.how_to_take_text?.trim());

  if (hasDaily || hasTiming || hasHow) {
    return (
      <Section title={ko.product.doseTiming}>
        {hasDaily ? (
          <MetaRow
            label={ko.product.dailyDose}
            value={p.daily_dose_text}
            muted={palette.muted}
          />
        ) : null}
        {hasTiming ? (
          <MetaRow
            label={ko.product.timing}
            value={p.timing_text}
            muted={palette.muted}
          />
        ) : hasHow ? (
          <MetaRow
            label={ko.product.howToTake}
            value={p.how_to_take_text}
            muted={palette.muted}
          />
        ) : null}
      </Section>
    );
  }

  const gist = composeDoseTimingGist(p);
  if (gist) {
    return (
      <Text style={[styles.doseGist, { color: palette.text }]}>{gist}</Text>
    );
  }

  return (
    <Text style={[styles.empty, { color: palette.muted }]}>
      {ko.confirm.notAvailable}
    </Text>
  );
}

const styles = StyleSheet.create({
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
  trustBlock: {
    gap: 6,
  },
  trustNone: {
    fontSize: 13,
    fontWeight: '600',
  },
  openDetailLink: {
    fontSize: 13,
    fontWeight: '600',
  },
  empty: {
    fontSize: 13,
  },
  doseGist: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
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
  claimTeaser: {
    fontSize: 14,
    lineHeight: 20,
  },
  moreLink: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  openDetailBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  openDetailBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
