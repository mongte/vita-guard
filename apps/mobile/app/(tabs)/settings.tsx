import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import {
  openSystemNotificationSettings,
  useDoseAlarmSync,
} from '@/features/dose-alarms';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';
import { PermissionBanner } from '@/widgets/alarms';

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { permission, ensurePermissionAndSync, lastResult } = useDoseAlarmSync();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.settings.title}</Text>

      <View style={[styles.card, { borderColor: palette.border }]} lightColor={palette.card} darkColor={palette.card}>
        <Text style={styles.label}>{ko.settings.account}</Text>
        <Text style={styles.value}>
          {user?.email ?? ko.settings.notSignedIn}
        </Text>
      </View>

      <View style={[styles.card, { borderColor: palette.border }]} lightColor={palette.card} darkColor={palette.card}>
        <Text style={styles.label}>{ko.settings.alarmsTitle}</Text>
        <Text style={[styles.body, { color: palette.muted }]}>{ko.settings.alarmsBody}</Text>
        <Text style={[styles.body, { color: palette.muted, marginTop: 6 }]}>
          {ko.alarms.reliabilityCopy}
        </Text>
        {permission === 'granted' ? (
          <Text style={[styles.statusOk, { color: palette.tint }]}>{ko.alarms.enabled}</Text>
        ) : permission === 'unsupported' ? (
          <Text style={[styles.body, { color: palette.muted }]}>{ko.alarms.unsupported}</Text>
        ) : (
          <PermissionBanner
            permission={permission}
            onRequest={() => void ensurePermissionAndSync()}
          />
        )}
        {lastResult && lastResult.scheduled > 0 ? (
          <Text style={[styles.body, { color: palette.muted, marginTop: 8 }]}>
            {ko.alarms.scheduledSummary(lastResult.scheduled)}
          </Text>
        ) : null}
        {permission === 'denied' ? (
          <Pressable
            style={[styles.inlineBtn, { borderColor: palette.border }]}
            onPress={() => void openSystemNotificationSettings()}
          >
            <Text style={{ fontWeight: '600' }}>{ko.alarms.openSettings}</Text>
          </Pressable>
        ) : permission === 'undetermined' ? (
          <Pressable
            style={[styles.inlineBtn, { backgroundColor: palette.tint, borderColor: palette.tint }]}
            onPress={() => void ensurePermissionAndSync()}
          >
            <Text style={{ fontWeight: '700', color: '#fff' }}>{ko.alarms.enable}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.card, { borderColor: palette.border }]} lightColor={palette.card} darkColor={palette.card}>
        <Text style={styles.label}>{ko.settings.trustPushTitle}</Text>
        <Text style={[styles.body, { color: palette.muted }]}>{ko.settings.trustPushBody}</Text>
        <Text style={[styles.body, { color: palette.muted, marginTop: 6 }]}>
          {ko.push.body}
        </Text>
        <Text style={[styles.body, { color: palette.muted, marginTop: 6 }]}>
          {ko.push.androidNote}
        </Text>
        <Text style={[styles.body, { color: palette.muted, marginTop: 4 }]}>
          {ko.push.iosNote}
        </Text>
      </View>

      <Pressable
        style={[styles.button, { borderColor: palette.border }]}
        onPress={() => router.push('/pending' as Href)}
        accessibilityRole="button"
      >
        <Text style={{ fontWeight: '600', color: palette.tint }}>
          {ko.settings.pendingQueue}
        </Text>
        <Text style={[styles.hint, { color: palette.muted }]}>
          {ko.settings.pendingQueueHint}
        </Text>
      </Pressable>

      <Pressable
        style={[styles.button, { borderColor: palette.danger }]}
        onPress={() => void signOut()}
      >
        <Text style={{ color: palette.danger, fontWeight: '600' }}>
          {ko.settings.signOut}
        </Text>
      </Pressable>

      <Text style={[styles.disclaimer, { color: palette.muted }]}>
        {ko.legal.disclaimer}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    opacity: 0.7,
  },
  value: {
    fontSize: 16,
  },
  body: {
    fontSize: 13,
    lineHeight: 18,
  },
  statusOk: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  inlineBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  button: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
  },
  hint: {
    fontSize: 12,
    textAlign: 'center',
  },
  disclaimer: {
    marginTop: 24,
    fontSize: 12,
    lineHeight: 18,
  },
});
