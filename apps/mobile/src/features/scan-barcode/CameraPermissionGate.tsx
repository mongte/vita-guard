import { useCameraPermissions } from 'expo-camera';
import type { ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  children: ReactNode;
  /** Optional secondary action when permission is blocked (e.g. go search). */
  onFallbackSearch?: () => void;
};

/**
 * Korean camera permission UX for barcode scan (PR5).
 * Loading → request/grant → denied (re-ask or Settings).
 */
export function CameraPermissionGate({ children, onFallbackSearch }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.tint} />
        <Text style={[styles.body, { color: palette.muted }]}>{ko.common.loading}</Text>
      </View>
    );
  }

  if (!permission.granted) {
    const permanentlyDenied = permission.canAskAgain === false;

    return (
      <View style={styles.center}>
        <Text style={styles.title}>{ko.scan.permissionTitle}</Text>
        <Text style={[styles.body, { color: palette.muted }]}>
          {permanentlyDenied ? ko.scan.permissionBlocked : ko.scan.permissionBody}
        </Text>

        {permanentlyDenied ? (
          <Pressable
            style={[styles.btn, { backgroundColor: palette.tint }]}
            onPress={() => void Linking.openSettings()}
            accessibilityRole="button"
          >
            <Text style={styles.btnText}>{ko.scan.openSettings}</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.btn, { backgroundColor: palette.tint }]}
            onPress={() => void requestPermission()}
            accessibilityRole="button"
          >
            <Text style={styles.btnText}>{ko.scan.grantPermission}</Text>
          </Pressable>
        )}

        {onFallbackSearch ? (
          <Pressable
            style={[styles.btnGhost, { borderColor: palette.border }]}
            onPress={onFallbackSearch}
            accessibilityRole="button"
          >
            <Text style={{ fontWeight: '600' }}>{ko.scan.searchInstead}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  btn: {
    marginTop: 8,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    minWidth: 200,
    alignItems: 'center',
  },
  btnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  btnGhost: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    minWidth: 200,
    alignItems: 'center',
  },
});
