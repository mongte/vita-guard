import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import { ProductApiError, type ProductCore } from '@/entities/product';
import { ConfirmProductSheet } from '@/features/product-confirm';
import { useProductDetail } from '@/features/product-detail';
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
};

/**
 * Product card: identity, dose/timing, claims, ingredients, Trust tiers.
 * Confirm sheet → insert user_stack_items (or swap) with started_at + interval (PR6).
 */
export function ProductDetailPage({ productId, highlightIssueId }: Props) {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch } = useProductDetail(productId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [swapActive, setSwapActive] = useState(() => Boolean(peekSwapIntent()));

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

  return (
    <>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.name}>{p.name}</Text>
        <Text style={[styles.manufacturer, { color: palette.muted }]}>
          {p.manufacturer_name?.trim() ||
            p.brand_name?.trim() ||
            ko.search.unknownManufacturer}
        </Text>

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
            <MetaRow label={ko.product.form} value={p.form} muted={palette.muted} />
          ) : null}
        </Section>

        <Section title={ko.product.claims}>
          {data.claims.length === 0 ? (
            <Text style={[styles.empty, { color: palette.muted }]}>{ko.product.noClaims}</Text>
          ) : (
            data.claims.map((c, i) => (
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
      </ScrollView>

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
        }}
        onClose={() => {
          setConfirmOpen(false);
          setSwapActive(Boolean(peekSwapIntent()));
        }}
        onSuccess={({ mode }) => {
          setSuccessMsg(mode === 'swap' ? ko.stack.swapSuccess : ko.stack.addSuccess);
          setSwapActive(Boolean(peekSwapIntent()));
          if (mode === 'swap') {
            router.replace('/(tabs)/stack' as Href);
          }
        }}
      />
    </>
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
    paddingBottom: 40,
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
  cta: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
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
