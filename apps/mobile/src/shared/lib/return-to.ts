import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

import { env } from '@/shared/config/env';

const STORAGE_KEY = 'vitaguard.auth.returnTo';

/** Relative Expo Router path, e.g. /stack or /pending/abc?x=1 */
const returnToSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (v) => v.startsWith('/') || v.startsWith(`${env.scheme}://`),
    'returnTo must be an in-app path or vitaguard:// URL',
  );

/**
 * Normalize deep-link URL / path into an Expo Router href string.
 * vitaguard://products/123 → /products/123
 * /pending/xyz → /pending/xyz
 */
export function normalizeReturnTo(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let path = trimmed;
  const schemePrefix = `${env.scheme}://`;
  if (path.startsWith(schemePrefix)) {
    path = '/' + path.slice(schemePrefix.length);
  }
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }

  const parsed = returnToSchema.safeParse(path);
  return parsed.success ? parsed.data : null;
}

export async function saveReturnTo(raw: string | null | undefined): Promise<void> {
  const normalized = normalizeReturnTo(raw);
  if (!normalized) {
    await AsyncStorage.removeItem(STORAGE_KEY);
    return;
  }
  await AsyncStorage.setItem(STORAGE_KEY, normalized);
}

export async function peekReturnTo(): Promise<string | null> {
  const value = await AsyncStorage.getItem(STORAGE_KEY);
  return normalizeReturnTo(value);
}

export async function consumeReturnTo(): Promise<string | null> {
  const value = await peekReturnTo();
  await AsyncStorage.removeItem(STORAGE_KEY);
  return value;
}

export async function clearReturnTo(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
