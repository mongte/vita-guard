import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { emailSchema } from '@/features/auth/schemas';
import { ko } from '@/shared/i18n/ko';
import { authFunnel } from '@/shared/observability';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

export default function LoginScreen() {
  const { sendOtp, isConfigured, signInDev } = useAuth();
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

  useEffect(() => {
    authFunnel.loginViewed();
  }, []);

  // If user lands on login in __DEV__ (e.g. after sign-out), one-tap re-entry.
  function onDevContinue() {
    signInDev();
    router.replace('/(tabs)');
  }

  const canSubmit = isConfigured && !busy;

  async function onSubmit() {
    if (!canSubmit) return;
    setError(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(ko.auth.invalidEmail);
      return;
    }
    setBusy(true);
    const result = await sendOtp(parsed.data);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    router.push({
      pathname: '/(auth)/verify-otp',
      params: { email: parsed.data },
    });
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <Text style={styles.title}>{ko.app.name}</Text>
        <Text style={styles.subtitle}>{ko.auth.loginSubtitle}</Text>

        <Text style={styles.label}>{ko.auth.emailLabel}</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder={ko.auth.emailPlaceholder}
          placeholderTextColor={palette.muted}
          style={[
            styles.input,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.card,
            },
          ]}
          value={email}
          onChangeText={setEmail}
          editable={!busy && isConfigured}
          onSubmitEditing={() => void onSubmit()}
        />

        {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
        {isDev ? (
          <Text style={[styles.warn, { color: palette.tint }]}>{ko.auth.devBypassHint}</Text>
        ) : null}
        {!isConfigured && !isDev ? (
          <Text style={[styles.warn, { color: palette.muted }]}>{ko.auth.notConfigured}</Text>
        ) : null}

        {isDev ? (
          <Pressable
            style={[styles.button, { backgroundColor: palette.tint }]}
            onPress={onDevContinue}
          >
            <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
              {ko.auth.devContinue}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[
              styles.button,
              {
                backgroundColor: palette.tint,
                opacity: canSubmit ? 1 : 0.5,
              },
            ]}
            onPress={() => void onSubmit()}
            disabled={!canSubmit}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
                {ko.auth.sendCode}
              </Text>
            )}
          </Pressable>
        )}

        {busy && !isDev ? (
          <Text style={[styles.warn, { color: palette.muted, textAlign: 'center' }]}>
            {ko.auth.sending}
          </Text>
        ) : null}

        <Text style={[styles.disclaimer, { color: palette.muted }]}>
          {ko.legal.disclaimer}
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    padding: 24,
    gap: 12,
    justifyContent: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    marginBottom: 16,
    opacity: 0.85,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  button: {
    marginTop: 8,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  error: {
    fontSize: 14,
  },
  warn: {
    fontSize: 13,
  },
  disclaimer: {
    marginTop: 24,
    fontSize: 12,
    lineHeight: 18,
  },
});
