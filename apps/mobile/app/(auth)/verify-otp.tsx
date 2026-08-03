import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { otpSchema } from '@/features/auth/schemas';
import { ko } from '@/shared/i18n/ko';
import { authFunnel } from '@/shared/observability';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

const RESEND_COOLDOWN_SEC = 45;

export default function VerifyOtpScreen() {
  const { verifyOtp, sendOtp } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = typeof params.email === 'string' ? params.email : '';
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];

  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);

  // Missing email → back to login (deep-link / stack mistakes)
  useEffect(() => {
    if (!email) {
      router.replace('/(auth)/login');
    }
  }, [email, router]);

  useEffect(() => {
    if (email) {
      authFunnel.otpScreenViewed();
    }
  }, [email]);

  // Countdown for resend
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function onVerify() {
    setError(null);
    const parsed = otpSchema.safeParse(otp);
    if (!parsed.success) {
      setError(ko.auth.invalidOtp);
      return;
    }
    if (!email) {
      setError(ko.auth.invalidEmail);
      return;
    }
    setBusy(true);
    const result = await verifyOtp(email, parsed.data);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    // Navigation + returnTo restore handled by useAuthGate on session change
  }

  async function onResend() {
    if (cooldown > 0 || busy || !email) return;
    setError(null);
    setBusy(true);
    const result = await sendOtp(email);
    setBusy(false);
    if (result.error) {
      // Failures already emit auth_otp_request_failed via sendOtp
      setError(result.error);
      return;
    }
    authFunnel.otpResend(); // successful resend only
    setCooldown(RESEND_COOLDOWN_SEC);
  }

  if (!email) {
    return null;
  }

  const resendDisabled = busy || cooldown > 0;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <Text style={styles.title}>{ko.auth.verifyTitle}</Text>
        <Text style={styles.subtitle}>{ko.auth.verifySubtitle(email)}</Text>

        <Text style={styles.label}>{ko.auth.otpLabel}</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="one-time-code"
          keyboardType="number-pad"
          maxLength={6}
          placeholder={ko.auth.otpPlaceholder}
          placeholderTextColor={palette.muted}
          style={[
            styles.input,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.card,
              letterSpacing: 8,
              textAlign: 'center',
              fontSize: 22,
            },
          ]}
          value={otp}
          onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
          editable={!busy}
          onSubmitEditing={() => void onVerify()}
        />

        {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}

        <Pressable
          style={[styles.button, { backgroundColor: palette.tint, opacity: busy ? 0.7 : 1 }]}
          onPress={() => void onVerify()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
              {ko.auth.verify}
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={() => void onResend()}
          disabled={resendDisabled}
          style={styles.linkBtn}
        >
          <Text style={{ color: resendDisabled ? palette.muted : palette.tint }}>
            {cooldown > 0 ? ko.auth.resendIn(cooldown) : ko.auth.resend}
          </Text>
        </Pressable>

        <Pressable onPress={() => router.replace('/(auth)/login')} disabled={busy} style={styles.linkBtn}>
          <Text style={{ color: palette.muted }}>{ko.auth.changeEmail}</Text>
        </Pressable>

        <Text style={[styles.disclaimer, { color: palette.muted }]}>
          {ko.legal.disclaimerShort}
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
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 15,
    marginBottom: 12,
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
    paddingVertical: 14,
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
  linkBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  disclaimer: {
    marginTop: 16,
    fontSize: 12,
    textAlign: 'center',
  },
});
