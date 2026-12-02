import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "teamly_access_token";
const REFRESH_TOKEN_KEY = "teamly_refresh_token";

// undefined = not yet hydrated from SecureStore; null = known absent
let accessTokenCache: string | null | undefined = undefined;
let refreshTokenCache: string | null | undefined = undefined;

export function _resetMemoryCacheForTests(): void {
  accessTokenCache = undefined;
  refreshTokenCache = undefined;
}

export const tokenStorage = {
  async getAccessToken(): Promise<string | null> {
    if (accessTokenCache !== undefined) {
      return accessTokenCache;
    }
    try {
      const value = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
      accessTokenCache = value;
      return value;
    } catch {
      return null;
    }
  },

  async setAccessToken(token: string): Promise<void> {
    accessTokenCache = token;
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
  },

  async getRefreshToken(): Promise<string | null> {
    if (refreshTokenCache !== undefined) {
      return refreshTokenCache;
    }
    try {
      const value = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
      refreshTokenCache = value;
      return value;
    } catch {
      return null;
    }
  },

  async setRefreshToken(token: string): Promise<void> {
    refreshTokenCache = token;
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  },

  async saveTokens(access: string, refresh: string): Promise<void> {
    accessTokenCache = access;
    refreshTokenCache = refresh;
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, access),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refresh),
    ]);
  },

  async clearTokens(): Promise<void> {
    accessTokenCache = null;
    refreshTokenCache = null;
    await Promise.all([
      Promise.resolve(SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)).catch(() => {}),
      Promise.resolve(SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)).catch(() => {}),
    ]);
  },
};
