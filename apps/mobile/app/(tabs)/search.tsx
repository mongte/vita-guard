import { StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

/**
 * Search placeholder. KD29: ff_anon_search OFF — search only after login
 * (enforced by root auth gate; this screen is never shown anonymously).
 */
export default function SearchScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.search.title}</Text>
      <Text style={styles.body}>{ko.search.placeholder}</Text>
      <Text style={styles.note}>{ko.search.loginRequired}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  body: {
    fontSize: 15,
    opacity: 0.85,
  },
  note: {
    fontSize: 13,
    opacity: 0.65,
  },
});
