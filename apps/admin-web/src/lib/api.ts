import { AuthTokens, TokenStorage, VyonexApiClient } from '@vyonex/api-client';

const STORAGE_KEY = 'vyonex_admin_web_tokens';

class LocalStorageTokenStorage implements TokenStorage {
  getTokens(): AuthTokens | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AuthTokens) : null;
    } catch {
      return null;
    }
  }

  setTokens(tokens: AuthTokens): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  }

  clearTokens(): void {
    localStorage.removeItem(STORAGE_KEY);
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const adminTokenStorage = new LocalStorageTokenStorage();

export const adminApi = new VyonexApiClient({
  baseUrl: API_BASE_URL,
  tokenStorage: adminTokenStorage,
});
