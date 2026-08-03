import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { deactivateAllDevices } from '@/entities/device';
import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';
import { env } from '@/shared/config/env';
import { ko } from '@/shared/i18n/ko';
import {
  authFunnel,
  captureException,
  mapAuthFailReason,
} from '@/shared/observability';

import { createDevSession, isDevSession } from './dev-session';
import { emailSchema, otpSchema } from './schemas';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isConfigured: boolean;
  /** True when using local __DEV__ fake session (no email OTP). */
  isDevAuth: boolean;
  sendOtp: (email: string) => Promise<{ error: string | null }>;
  verifyOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  /** __DEV__ only: skip OTP and enter with a synthetic session. */
  signInDev: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function useDevAuthBypass(): boolean {
  // Compile-time gate: production builds strip this path.
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const devBypass = useDevAuthBypass();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    // Dev: enter immediately without email OTP (simulator / Expo Go).
    if (devBypass) {
      setSession(createDevSession());
      setIsLoading(false);
      authFunnel.loginViewed(); // still emit for funnel local logs
      return;
    }

    if (!isSupabaseReady()) {
      setSession(null);
      setIsLoading(false);
      return;
    }

    const client = getSupabase();

    client.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setSession(data.session);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setSession(null);
          setIsLoading(false);
        }
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setIsLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [devBypass]);

  const signInDev = useCallback(() => {
    if (!devBypass) return;
    setSession(createDevSession());
    setIsLoading(false);
  }, [devBypass]);

  const sendOtp = useCallback(async (email: string) => {
    if (devBypass) {
      // Should not be needed — still allow if someone is testing OTP UI later.
      return { error: null };
    }
    if (!env.isSupabaseConfigured) {
      return { error: ko.auth.notConfigured };
    }
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      return { error: ko.auth.invalidEmail };
    }
    try {
      const { error } = await getSupabase().auth.signInWithOtp({
        email: parsed.data,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) {
        authFunnel.otpRequestFailed(mapAuthFailReason(error, 'send_failed'));
        return { error: error.message || ko.auth.sendFailed };
      }
      authFunnel.otpRequested();
      return { error: null };
    } catch (e) {
      captureException(e, { phase: 'send_otp' });
      authFunnel.otpRequestFailed('exception');
      return { error: e instanceof Error ? e.message : ko.auth.sendFailed };
    }
  }, [devBypass]);

  const verifyOtp = useCallback(async (email: string, token: string) => {
    if (devBypass) {
      setSession(createDevSession());
      return { error: null };
    }
    if (!env.isSupabaseConfigured) {
      return { error: ko.auth.notConfigured };
    }
    const emailParsed = emailSchema.safeParse(email);
    const otpParsed = otpSchema.safeParse(token);
    if (!emailParsed.success) {
      return { error: ko.auth.invalidEmail };
    }
    if (!otpParsed.success) {
      return { error: ko.auth.invalidOtp };
    }
    authFunnel.otpVerifyAttempt();
    try {
      const { error } = await getSupabase().auth.verifyOtp({
        email: emailParsed.data,
        token: otpParsed.data,
        type: 'email',
      });
      if (error) {
        authFunnel.otpVerifyFailed(mapAuthFailReason(error, 'verify_failed'));
        return { error: error.message || ko.auth.verifyFailed };
      }
      authFunnel.otpVerifySuccess();
      return { error: null };
    } catch (e) {
      captureException(e, { phase: 'verify_otp' });
      authFunnel.otpVerifyFailed('exception');
      return { error: e instanceof Error ? e.message : ko.auth.verifyFailed };
    }
  }, [devBypass]);

  const signOut = useCallback(async () => {
    if (devBypass || isDevSession(session)) {
      setSession(null);
      authFunnel.signedOut();
      return;
    }
    if (!isSupabaseReady()) {
      setSession(null);
      authFunnel.signedOut();
      return;
    }
    try {
      await deactivateAllDevices();
    } catch {
      // best-effort
    }
    await getSupabase().auth.signOut();
    authFunnel.signedOut();
  }, [devBypass, session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isLoading,
      isConfigured: env.isSupabaseConfigured || devBypass,
      isDevAuth: isDevSession(session),
      sendOtp,
      verifyOtp,
      signInDev,
      signOut,
    }),
    [session, isLoading, devBypass, sendOtp, verifyOtp, signInDev, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
