import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ProductDetailPage } from '@/pages/product-detail';
import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

/**
 * Product detail deep link: /product/:id (auth-gated via root useAuthGate).
 */
export default function ProductDetailRoute() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const raw = params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;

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
      <ProductDetailPage productId={id} />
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
