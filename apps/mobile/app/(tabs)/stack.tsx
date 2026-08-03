import { StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

/** Stack tab placeholder — My Stack feature lands in later PRs. */
export default function StackScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.stack.title}</Text>
      <Text style={styles.body}>{ko.stack.placeholder}</Text>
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
});
