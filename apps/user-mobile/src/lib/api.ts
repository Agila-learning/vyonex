import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { AuthTokens, TokenStorage, VyonexApiClient } from '@vyonex/api-client';

const TOKEN_KEY = 'vyonex_user_mobile_tokens';
const API_OVERRIDE_KEY = 'vyonex_user_api_base_url';

function normalizeApiUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return cleaned;
  return cleaned.endsWith('/api/v1') ? cleaned : `${cleaned}/api/v1`;
}

export const DEFAULT_API_BASE_URL = normalizeApiUrl(
  process.env.EXPO_PUBLIC_API_BASE_URL ||
    process.env.EXPO_PUBLIC_API_URL ||
    (Platform.OS === 'web' || Platform.OS === 'ios'
      ? 'http://localhost:5000/api/v1'
      : 'http://10.0.2.2:5000/api/v1'),
);

async function readStoredString(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return (globalThis as { localStorage?: Storage }).localStorage?.getItem(key) ?? null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeStoredString(key: string, val: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      (globalThis as { localStorage?: Storage }).localStorage?.setItem(key, val);
    } else {
      await SecureStore.setItemAsync(key, val);
    }
  } catch {
    // Ignore storage failure cleanly
  }
}

async function removeStoredString(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      (globalThis as { localStorage?: Storage }).localStorage?.removeItem(key);
    } else {
      await SecureStore.deleteItemAsync(key);
    }
  } catch {
    // Ignore storage failure cleanly
  }
}

class MobileTokenStorage implements TokenStorage {
  async getTokens(): Promise<AuthTokens | null> {
    try {
      const raw = await readStoredString(TOKEN_KEY);
      return raw ? (JSON.parse(raw) as AuthTokens) : null;
    } catch {
      return null;
    }
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    await writeStoredString(TOKEN_KEY, JSON.stringify(tokens));
  }

  async clearTokens(): Promise<void> {
    await removeStoredString(TOKEN_KEY);
  }
}

export const mobileTokenStorage = new MobileTokenStorage();

export const userApi = new VyonexApiClient({
  baseUrl: DEFAULT_API_BASE_URL,
  timeoutMs: 25000,
  tokenStorage: mobileTokenStorage,
});

export function getRuntimeApiBaseUrl(): string {
  return userApi.getBaseUrl();
}

export function getSocketBaseUrl(): string {
  return userApi.getBaseUrl().replace(/\/api\/v1\/?$/, '');
}

/**
 * Rewrites local dev media URLs (localhost / 127.0.0.1 / 10.0.2.2) to the
 * active runtime backend origin so mobile APKs stream videos & avatars cleanly.
 */
export function resolveMediaUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const origin = getSocketBaseUrl();
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  const localMatch = /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/.*)$/i.exec(trimmed);
  if (localMatch) {
    return `${origin}${localMatch[3]}`;
  }
  return trimmed;
}

export async function initRuntimeApiBaseUrl(): Promise<string> {
  const override = await readStoredString(API_OVERRIDE_KEY);
  if (override) {
    const normalized = normalizeApiUrl(override);
    if (normalized) {
      userApi.setBaseUrl(normalized);
      return normalized;
    }
  }
  return userApi.getBaseUrl();
}

export async function setRuntimeApiBaseUrl(nextUrl: string): Promise<string> {
  const trimmed = nextUrl.trim();
  if (!trimmed) {
    await removeStoredString(API_OVERRIDE_KEY);
    userApi.setBaseUrl(DEFAULT_API_BASE_URL);
    return DEFAULT_API_BASE_URL;
  }
  const normalized = normalizeApiUrl(trimmed);
  await writeStoredString(API_OVERRIDE_KEY, normalized);
  userApi.setBaseUrl(normalized);
  return normalized;
}
