import { create } from "zustand";
import { tokenStorage } from "../services/tokenStorage";
import { apiClient, registerUnauthorizedHandler } from "../services/apiClient";
import { queryClient } from "../services/queryClient";
import { clearPendingNotificationQueue } from "../services/notificationCaptureService";
import { deregisterPushTokenAsync } from "../services/pushNotificationService";
import { useThemeStore } from "./themeStore";
import { useAssignmentFilterStore } from "./assignmentFilterStore";
import { usePasswordResetStore } from "./passwordResetStore";

function clearSessionState() {
  queryClient.clear();
  const clearQueuePromise = clearPendingNotificationQueue();
  useThemeStore.getState().reset();
  useAssignmentFilterStore.getState().resetAll();
  usePasswordResetStore.getState().resetFlow();
  useAuthStore.setState({ user: null, isAuthenticated: false });
  return clearQueuePromise;
}

export interface User {
  id: number;
  username: string;
  email: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (username, password) => {
    const response = await apiClient.post("/auth/token/", { username, password });
    const { access, refresh } = response.data;
    await tokenStorage.saveTokens(access, refresh);
    set({ isAuthenticated: true });
  },

  register: async (username, email, password) => {
    const response = await apiClient.post("/auth/register/", {
      username,
      email,
      password,
    });
    const { access, refresh, id } = response.data;
    await tokenStorage.saveTokens(access, refresh);
    set({
      user: { id, username, email },
      isAuthenticated: true,
    });
  },

  logout: async () => {
    await deregisterPushTokenAsync();
    const refresh = await tokenStorage.getRefreshToken();
    const blacklistPromise = refresh
      ? apiClient
          .post("/auth/token/blacklist/", { refresh }, { timeout: 3000 })
          .catch(() => {})
      : null;
    await tokenStorage.clearTokens();
    await clearSessionState();
    if (blacklistPromise) {
      await Promise.race([
        blacklistPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 50)),
      ]);
    }
  },

  checkAuth: async () => {
    const token = await tokenStorage.getAccessToken();
    set({ isAuthenticated: !!token, isLoading: false });
  },
}));

registerUnauthorizedHandler(() => {
  clearSessionState();
});
