import { useLocalSearchParams, Stack } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { getLegalDoc } from '@/shared/legal/docs';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

export default function LegalDocScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const doc = typeof slug === 'string' ? getLegalDoc(slug) : null;

  if (!doc) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: ko.notFound.title }} />
        <Text>{ko.notFound.body}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: doc.title }} />
      <Text style={styles.title}>{doc.title}</Text>
      <Text style={[styles.body, { color: palette.text }]}>{doc.body}</Text>
      <Text style={[styles.footer, { color: palette.muted }]}>
        {ko.legal.stubNotice}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    paddingBottom: 48,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 4,
  },
  body: {
    fontSize: 15,
    lineHeight: 24,
  },
  footer: {
    marginTop: 16,
    fontSize: 12,
    lineHeight: 18,
  },
});
