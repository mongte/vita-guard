import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { normalizeQueryParam } from '@/features/product-detail';
import { ProductDetailPage } from '@/pages/product-detail';
import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

/**
 * Catalog product detail: /product/:id (login optional).
 * useAuthGate only restores returnTo after OTP — does not force login here.
 * Push / design scheme: vitaguard://products/:id/issues/:issueId → ?issueId=
 * Optional: ?view=summary|detail · ?from=scan|search|push|link
 */
export default function ProductDetailRoute() {
  const params = useLocalSearchParams<{
    id: string | string[];
    issueId?: string | string[];
    view?: string | string[];
    from?: string | string[];
  }>();
  const id = normalizeQueryParam(params.id);
  const issueId = normalizeQueryParam(params.issueId);
  const viewParam = params.view;
  const fromParam = params.from;

  if (!id) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: ko.product.title }} />
        <Text>{ko.product.notFound}</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: ko.product.title, headerBackTitle: ko.common.back }} />
      <ProductDetailPage
        productId={id}
        highlightIssueId={issueId}
        viewParam={viewParam}
        fromParam={fromParam}
      />
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
