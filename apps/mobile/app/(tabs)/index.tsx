import { StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.home.title}</Text>
      <Text style={styles.body}>{ko.home.placeholder}</Text>
      <Text style={styles.disclaimer}>{ko.legal.disclaimerShort}</Text>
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
  disclaimer: {
    marginTop: 24,
    fontSize: 12,
    opacity: 0.6,
  },
});

