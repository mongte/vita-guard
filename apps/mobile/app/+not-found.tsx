import { Link, Stack } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: ko.notFound.title }} />
      <View style={styles.container}>
        <Text style={styles.title}>{ko.notFound.body}</Text>
        <Link href="/" style={styles.link}>
          <Text style={styles.linkText}>{ko.notFound.goHome}</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  link: {
    marginTop: 15,
    paddingVertical: 15,
  },
  linkText: {
    fontSize: 14,
    color: '#0a7f5a',
  },
});
