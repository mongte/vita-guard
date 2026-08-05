import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { Text, View } from '@/shared/ui/Themed';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section} lightColor="transparent" darkColor="transparent">
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
});
