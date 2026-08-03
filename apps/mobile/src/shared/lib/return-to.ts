import AsyncStorage from '@react-native-async-storage/async-storage';

import { env } from '@/shared/config/env';

const STORAGE_KEY = 'vitaguard.auth.returnTo';
const MAX_LEN = 2048;

/**
 * Normalize deep-link URL / path into an Expo Router href (path + query).
 * vitaguard://products/123?x=1 → /products/123?x=1
 * /pending/xyz → /pending/xyz
 *
 * Rejects protocol-relative paths (//…), empty roots, and non-app schemes.
 */
export function normalizeReturnTo(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let input = raw.trim();
  if (!input || input.length > MAX_LEN) return null;

  // Absolute http(s) — not an in-app deep link
  if (/^https?:\/\//i.test(input)) return null;

  const schemePrefix = `${env.scheme}://`;
  if (input.startsWith(schemePrefix)) {
    input = input.slice(schemePrefix.length);
    // Drop accidental leading slashes after scheme so we own the single leading /
    input = input.replace(/^\/+/, '');
    input = `/${input}`;
  } else if (!input.startsWith('/')) {
    input = `/${input}`;
  }

  // Protocol-relative or empty host-style after strip
  if (input.startsWith('//')) return null;

  // Drop hash fragment
  const hashIdx = input.indexOf('#');
  if (hashIdx >= 0) {
    input = input.slice(0, hashIdx);
  }

  const qIdx = input.indexOf('?');
  let pathname = qIdx >= 0 ? input.slice(0, qIdx) : input;
  const query = qIdx >= 0 ? input.slice(qIdx + 1) : '';

  // Collapse duplicate slashes in pathname only (preserve query as-is)
  pathname = pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  // Root alone is not a useful return target
  if (!pathname || pathname === '/') {
    return null;
  }

  // Path must stay absolute in-app (single leading slash)
  if (!pathname.startsWith('/') || pathname.startsWith('//')) {
    return null;
  }

  const result = query ? `${pathname}?${query}` : pathname;
  if (result.length > MAX_LEN) return null;
  return result;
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

/**
 * Atomically read + clear. Safe under concurrent callers only if callers
 * also use a single-flight lock (see useAuthGate restoreOnceRef).
 */
export async function consumeReturnTo(): Promise<string | null> {
  const value = await peekReturnTo();
  await AsyncStorage.removeItem(STORAGE_KEY);
  return value;
}

export async function clearReturnTo(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

/** True for bare tab roots that should not be stored as returnTo. */
export function isDefaultTabPath(path: string | null | undefined): boolean {
  if (!path) return true;
  const bare = path.split('?')[0] ?? path;
  return (
    bare === '/' ||
    bare === '/(tabs)' ||
    bare === '/(tabs)/' ||
    bare === '/(tabs)/index' ||
    bare === '/index'
  );
}

export function isAuthPath(path: string | null | undefined): boolean {
  if (!path) return false;
  const bare = path.split('?')[0] ?? path;
  return bare.startsWith('/(auth)') || bare.startsWith('/login') || bare.startsWith('/verify-otp');
}
