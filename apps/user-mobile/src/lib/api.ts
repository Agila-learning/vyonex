import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { AuthTokens, TokenStorage, VyonexApiClient } from '@vyonex/api-client';

const TOKEN_KEY = 'vyonex_user_mobile_tokens';

class MobileTokenStorage implements TokenStorage {
  async getTokens(): Promise<AuthTokens | null> {
    try {
      const raw =
        Platform.OS === 'web'
          ? localStorage.getItem(TOKEN_KEY)
          : await SecureStore.getItemAsync(TOKEN_KEY);
      return raw ? (JSON.parse(raw) as AuthTokens) : null;
    } catch {
      return null;
    }
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    const serialized = JSON.stringify(tokens);
    if (Platform.OS === 'web') {
      localStorage.setItem(TOKEN_KEY, serialized);
    } else {
      await SecureStore.setItemAsync(TOKEN_KEY, serialized);
    }
  }

  async clearTokens(): Promise<void> {
    if (Platform.OS === 'web') {
      localStorage.removeItem(TOKEN_KEY);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  }
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:5000/api/v1';

export const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
export const mobileTokenStorage = new MobileTokenStorage();

export const userApi = new VyonexApiClient({
  baseUrl: API_BASE_URL,
  tokenStorage: mobileTokenStorage,
});
