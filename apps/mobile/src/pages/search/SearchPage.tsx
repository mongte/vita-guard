import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native';

import { ProductApiError, type ProductMatch } from '@/entities/product';
import {
  SubmitPendingSheet,
  type SubmitPendingPrefill,
} from '@/features/pending-queue';
import {
  MIN_QUERY_LEN,
  ProductResultRow,
  useMatchProducts,
} from '@/features/search-product';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

const DEBOUNCE_MS = 350;

/**
 * Search screen composition (authenticated; KD29).
 * List shows name + manufacturer; tap → product detail.
 * Empty / miss → optional open pending (G8 / PR10a).
 */
export function SearchPage() {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  const [input, setInput] = useState('');
  const [debounced, setDebounced] = useState('');
  const [pendingOpen, setPendingOpen] = useState(false);
  const [pendingPrefill, setPendingPrefill] = useState<SubmitPendingPrefill | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(input.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  const { data, isFetching, isError, error, isFetched } = useMatchProducts(debounced);

  const results = data ?? [];
  const showEmpty =
    debounced.length >= MIN_QUERY_LEN && isFetched && !isFetching && results.length === 0;
  const showHint = debounced.length < MIN_QUERY_LEN;

  function errorMessage(): string {
    if (error instanceof ProductApiError) {
      if (error.code === 'rate_limit') return ko.search.rateLimited;
      if (error.code === 'not_authenticated') return ko.search.loginRequired;
      if (error.code === 'not_configured') return ko.auth.notConfigured;
    }
    return ko.search.error;
  }

  function onSelect(item: ProductMatch) {
    router.push(`/product/${item.product_id}?view=summary&from=search` as Href);
  }

  function openNotListed() {
    setPendingPrefill({ queryText: debounced || input.trim() || null });
    setPendingOpen(true);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.search.title}</Text>
      <Text style={[styles.hint, { color: palette.muted }]}>{ko.search.subtitle}</Text>

      <TextInput
        value={input}
        onChangeText={setInput}
        placeholder={ko.search.inputPlaceholder}
        placeholderTextColor={palette.muted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[
          styles.input,
          {
            color: palette.text,
            borderColor: palette.border,
            backgroundColor: palette.card,
          },
        ]}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/(tabs)/scan' as Href)}
        style={[styles.scanLink, { borderColor: palette.border }]}
      >
        <Text style={[styles.scanLinkText, { color: palette.tint }]}>
          {ko.scan.title} →
        </Text>
      </Pressable>

      {isFetching ? (
        <View style={styles.center} lightColor="transparent" darkColor="transparent">
          <ActivityIndicator color={palette.tint} />
          <Text style={[styles.status, { color: palette.muted }]}>{ko.common.loading}</Text>
        </View>
      ) : null}

      {isError ? (
        <Text style={[styles.status, { color: palette.danger }]}>{errorMessage()}</Text>
      ) : null}

      {showHint && !isFetching ? (
        <Text style={[styles.status, { color: palette.muted }]}>{ko.search.minChars}</Text>
      ) : null}

      {showEmpty ? (
        <View style={styles.emptyBox} lightColor="transparent" darkColor="transparent">
          <Text style={[styles.status, { color: palette.muted }]}>{ko.search.noResults}</Text>
          <Pressable
            style={[styles.notListed, { borderColor: palette.border }]}
            onPress={openNotListed}
            accessibilityRole="button"
          >
            <Text style={{ fontWeight: '600', color: palette.tint }}>
              {ko.search.notListed}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(item) => item.product_id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ProductResultRow item={item} onPress={onSelect} />
        )}
        ItemSeparatorComponent={() => <View style={styles.sep} lightColor="transparent" darkColor="transparent" />}
      />

      <SubmitPendingSheet
        visible={pendingOpen}
        prefill={pendingPrefill}
        onClose={() => setPendingOpen(false)}
        onSuccess={(id) => router.push(`/pending/${id}` as Href)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 12,
    lineHeight: 18,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 8,
  },
  scanLink: {
    alignSelf: 'flex-start',
    marginBottom: 12,
    paddingVertical: 4,
  },
  scanLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  status: {
    fontSize: 13,
    marginBottom: 8,
  },
  emptyBox: {
    gap: 8,
    marginBottom: 8,
  },
  notListed: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  list: {
    paddingBottom: 32,
    gap: 0,
  },
  sep: {
    height: 8,
  },
});
