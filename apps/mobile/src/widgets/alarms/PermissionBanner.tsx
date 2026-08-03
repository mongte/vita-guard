import { Pressable, StyleSheet } from 'react-native';

import {
  openSystemNotificationSettings,
  type DosePermissionStatus,
} from '@/features/dose-alarms';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  permission: DosePermissionStatus;
  onRequest?: () => void;
};

/**
 * Korean permission UX — denial banner + Settings deep-link (reliability contract).
 */
export function PermissionBanner({ permission, onRequest }: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  if (permission === 'granted' || permission === 'unsupported') {
    return null;
  }

  return (
    <View
      style={[styles.banner, { borderColor: palette.border, backgroundColor: palette.card }]}
      lightColor={palette.card}
      darkColor={palette.card}
    >
      <Text style={styles.title}>{ko.alarms.permissionBanner}</Text>
      <Text style={[styles.body, { color: palette.muted }]}>{ko.alarms.reliabilityCopy}</Text>
      <View style={styles.actions} lightColor="transparent" darkColor="transparent">
        {permission === 'undetermined' && onRequest ? (
          <Pressable
            style={[styles.btn, { backgroundColor: palette.tint }]}
            onPress={onRequest}
          >
            <Text style={styles.btnPrimaryText}>{ko.alarms.enable}</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.btn, styles.ghost, { borderColor: palette.border }]}
            onPress={() => void openSystemNotificationSettings()}
          >
            <Text style={{ fontWeight: '700' }}>{ko.alarms.openSettings}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  body: {
    fontSize: 12,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  btn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ghost: {
    borderWidth: 1,
  },
  btnPrimaryText: {
    color: '#fff',
    fontWeight: '700',
  },
});
