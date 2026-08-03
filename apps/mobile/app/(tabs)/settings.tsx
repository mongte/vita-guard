import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import { deleteAccount } from '@/features/account/delete-account';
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
  const { user, signOut, isDevAuth } = useAuth();
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { permission, ensurePermissionAndSync, lastResult } = useDoseAlarmSync();
  const [deleting, setDeleting] = useState(false);

  const openLegal = useCallback(
    (slug: 'privacy' | 'terms' | 'disclaimer') => {
      router.push(`/legal/${slug}`);
    },
    [router],
  );

  const onDeleteAccount = useCallback(() => {
    if (!user || deleting) return;

    Alert.alert(
      ko.settings.deleteAccountConfirmTitle,
      ko.settings.deleteAccountConfirmMessage,
      [
        { text: ko.common.cancel, style: 'cancel' },
        {
          text: ko.settings.deleteAccountConfirmAction,
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeleting(true);
              const result = await deleteAccount();
              setDeleting(false);
              if (!result.ok) {
                Alert.alert(ko.common.error, result.error);
                return;
              }
              Alert.alert(ko.settings.deleteAccountSuccess);
            })();
          },
        },
      ],
    );
  }, [user, deleting]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.container}
    >
      <Text style={styles.title}>{ko.settings.title}</Text>

      <View
        style={[styles.card, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Text style={styles.label}>{ko.settings.account}</Text>
        <Text style={styles.value}>{user?.email ?? ko.settings.notSignedIn}</Text>
        {isDevAuth ? (
          <Text style={[styles.body, { color: palette.tint, marginTop: 4 }]}>
            {ko.auth.devBadge}
          </Text>
        ) : null}
      </View>

      <View
        style={[styles.card, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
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
            style={[
              styles.inlineBtn,
              { backgroundColor: palette.tint, borderColor: palette.tint },
            ]}
            onPress={() => void ensurePermissionAndSync()}
          >
            <Text style={{ fontWeight: '700', color: '#fff' }}>{ko.alarms.enable}</Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={[styles.card, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Text style={styles.label}>{ko.settings.trustPushTitle}</Text>
        <Text style={[styles.body, { color: palette.muted }]}>{ko.settings.trustPushBody}</Text>
        <Text style={[styles.body, { color: palette.muted, marginTop: 6 }]}>{ko.push.body}</Text>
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

      <Text style={[styles.sectionLabel, { color: palette.muted }]}>
        {ko.settings.legalSection}
      </Text>
      <View
        style={[styles.card, { borderColor: palette.border, paddingVertical: 4 }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <LegalRow
          label={ko.settings.privacy}
          borderColor={palette.border}
          onPress={() => openLegal('privacy')}
        />
        <LegalRow
          label={ko.settings.terms}
          borderColor={palette.border}
          onPress={() => openLegal('terms')}
        />
        <LegalRow
          label={ko.settings.disclaimerLink}
          borderColor={palette.border}
          onPress={() => openLegal('disclaimer')}
          last
        />
      </View>

      {user ? (
        <Pressable
          style={[styles.button, { borderColor: palette.border }]}
          onPress={() => void signOut()}
          disabled={deleting}
        >
          <Text style={{ color: palette.text, fontWeight: '600' }}>
            {ko.settings.signOut}
          </Text>
        </Pressable>
      ) : null}

      {user ? (
        <Pressable
          style={[
            styles.button,
            { borderColor: palette.danger, opacity: deleting ? 0.6 : 1 },
          ]}
          onPress={onDeleteAccount}
          disabled={deleting}
        >
          {deleting ? (
            <ActivityIndicator color={palette.danger} />
          ) : (
            <Text style={{ color: palette.danger, fontWeight: '600' }}>
              {ko.settings.deleteAccount}
            </Text>
          )}
        </Pressable>
      ) : null}

      {deleting ? (
        <Text style={[styles.disclaimer, { color: palette.muted, marginTop: 0 }]}>
          {ko.settings.deletingAccount}
        </Text>
      ) : null}

      <Text style={[styles.disclaimer, { color: palette.muted }]}>
        {ko.legal.disclaimer}
      </Text>
    </ScrollView>
  );
}

function LegalRow({
  label,
  onPress,
  borderColor,
  last,
}: {
  label: string;
  onPress: () => void;
  borderColor: string;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.legalRow,
        !last
          ? {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: borderColor,
            }
          : null,
      ]}
    >
      <Text style={styles.legalRowText}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    gap: 16,
    paddingBottom: 48,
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
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: -8,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  legalRowText: {
    fontSize: 16,
  },
  chevron: {
    fontSize: 20,
    opacity: 0.4,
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
    marginTop: 8,
    fontSize: 12,
    lineHeight: 18,
  },
});
