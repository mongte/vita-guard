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

import { emailSchema, otpSchema } from './schemas';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isConfigured: boolean;
  sendOtp: (email: string) => Promise<{ error: string | null }>;
  verifyOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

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
  }, []);

  const sendOtp = useCallback(async (email: string) => {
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
        return { error: error.message || ko.auth.sendFailed };
      }
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : ko.auth.sendFailed };
    }
  }, []);

  const verifyOtp = useCallback(async (email: string, token: string) => {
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
    try {
      const { error } = await getSupabase().auth.verifyOtp({
        email: emailParsed.data,
        token: otpParsed.data,
        type: 'email',
      });
      if (error) {
        return { error: error.message || ko.auth.verifyFailed };
      }
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : ko.auth.verifyFailed };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseReady()) {
      setSession(null);
      return;
    }
    // Deactivate push tokens while JWT still valid (design: logout suppress)
    try {
      await deactivateAllDevices();
    } catch {
      // best-effort
    }
    await getSupabase().auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isLoading,
      isConfigured: env.isSupabaseConfigured,
      sendOtp,
      verifyOtp,
      signOut,
    }),
    [session, isLoading, sendOtp, verifyOtp, signOut],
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
