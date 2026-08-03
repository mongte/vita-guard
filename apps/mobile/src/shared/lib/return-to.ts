import AsyncStorage from '@react-native-async-storage/async-storage';

import { env } from '@/shared/config/env';

const STORAGE_KEY = 'vitaguard.auth.returnTo';
const MAX_LEN = 2048;

/**
 * Map design scheme paths onto Expo Router routes.
 * vitaguard://products/:id → /product/:id
 * vitaguard://products/:id/issues/:issueId → /product/:id?issueId=
 * /stack → /(tabs)/stack
 */
export function mapDesignPathToAppHref(
  pathname: string,
  query: string,
): { pathname: string; query: string } {
  let path = pathname;
  let q = query;

  const issueMatch = path.match(/^\/products\/([^/]+)\/issues\/([^/]+)\/?$/i);
  if (issueMatch) {
    path = `/product/${issueMatch[1]}`;
    const issueId = issueMatch[2]!;
    const params = new URLSearchParams(q);
    params.set('issueId', issueId);
    q = params.toString();
    return { pathname: path, query: q };
  }

  const productMatch = path.match(/^\/products\/([^/]+)\/?$/i);
  if (productMatch) {
    return { pathname: `/product/${productMatch[1]}`, query: q };
  }

  if (path === '/stack') {
    return { pathname: '/(tabs)/stack', query: q };
  }

  return { pathname: path, query: q };
}

/**
 * Normalize deep-link URL / path into an Expo Router href (path + query).
 * vitaguard://products/123/issues/456 → /product/123?issueId=456
 * vitaguard://products/123 → /product/123
 * /pending/xyz → /pending/xyz
 * exp://127.0.0.1:8081/--/stack?x=1 → /(tabs)/stack?x=1  (Expo Go dev form)
 *
 * Rejects protocol-relative paths (//…), empty roots, bare non-app schemes
 * (exp:// without /--/, http(s), etc.).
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
    input = input.replace(/^\/+/, '');
    input = `/${input}`;
  } else {
    // Expo Go / dev client: exp(s)://host/--/path?query
    const expoDev = input.match(/^(?:exp|exps):\/\/[^/?#]+\/--(\/[^#]*)$/i);
    if (expoDev?.[1]) {
      input = expoDev[1];
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
      // Any other absolute scheme (exp without /--/, custom, etc.)
      return null;
    } else if (!input.startsWith('/')) {
      input = `/${input}`;
    }
  }

  // Protocol-relative or scheme smuggled into path (e.g. /exp://…)
  if (input.startsWith('//') || /:\/\//.test(input.split('?')[0] ?? '')) {
    return null;
  }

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

  // Path must stay absolute in-app (single leading slash, no scheme residue)
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('://')) {
    return null;
  }

  const mapped = mapDesignPathToAppHref(pathname, query);
  const result = mapped.query
    ? `${mapped.pathname}?${mapped.query}`
    : mapped.pathname;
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
 * Atomically read + clear. Prefer peek + clearReturnTo in cancel-safe
 * navigation flows (see useAuthGate) so storage is not wiped before navigate.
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
