import { create } from "zustand";
import * as SecureStore from "expo-secure-store";
import { colorScheme } from "nativewind";
import { apiClient } from "../services/apiClient";
import { isAbortError } from "../hooks/useCoalescedMutation";

export type ThemeMode = "SYSTEM" | "LIGHT" | "DARK";

const THEME_STORAGE_KEY = "teamly_theme_mode";

function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === "SYSTEM" || value === "LIGHT" || value === "DARK";
}

function applyNativeWindScheme(mode: ThemeMode) {
  colorScheme?.set?.(
    mode === "SYSTEM" ? "system" : mode === "DARK" ? "dark" : "light"
  );
}

function persistLocalTheme(mode: ThemeMode) {
  const write = () => {
    void Promise.resolve(SecureStore.setItemAsync(THEME_STORAGE_KEY, mode)).catch(
      () => {}
    );
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(write);
  } else {
    write();
  }
}

interface ThemeState {
  theme: ThemeMode;
  isLoading: boolean;
  setTheme: (mode: ThemeMode) => void;
  hydrateLocalTheme: () => Promise<void>;
  loadTheme: () => Promise<void>;
  reset: () => void;
}

let themeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let themeAbortController: AbortController | null = null;
let confirmedServerTheme: ThemeMode | null = null;

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: "SYSTEM",
  isLoading: true,

  setTheme: (mode: ThemeMode) => {
    const fallbackTheme = confirmedServerTheme ?? get().theme;
    applyNativeWindScheme(mode);
    set({ theme: mode });
    persistLocalTheme(mode);

    if (themeDebounceTimer) {
      clearTimeout(themeDebounceTimer);
    }

    themeDebounceTimer = setTimeout(async () => {
      themeDebounceTimer = null;

      if (confirmedServerTheme === mode && !themeAbortController) {
        return;
      }

      if (themeAbortController) {
        themeAbortController.abort();
      }

      const controller = new AbortController();
      themeAbortController = controller;

      try {
        await apiClient.patch(
          "/auth/preferences/",
          { theme: mode },
          { signal: controller.signal }
        );
        if (themeAbortController === controller) {
          confirmedServerTheme = mode;
          themeAbortController = null;
        }
      } catch (error) {
        const isCurrent = themeAbortController === controller;
        if (isCurrent) {
          themeAbortController = null;
        }
        if (isAbortError(error)) {
          return;
        }
        if (isCurrent && !themeDebounceTimer) {
          const revertTo = confirmedServerTheme ?? fallbackTheme;
          applyNativeWindScheme(revertTo);
          set({ theme: revertTo });
          persistLocalTheme(revertTo);
        }
      }
    }, 300);
  },

  hydrateLocalTheme: async () => {
    try {
      const cached = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
      if (isValidThemeMode(cached)) {
        applyNativeWindScheme(cached);
        set({ theme: cached, isLoading: false });
      }
    } catch {
      // Ignore storage read failure and wait for server preference
    }
  },

  loadTheme: async () => {
    try {
      const res = await apiClient.get("/auth/preferences/");
      const raw = res.data?.theme;
      const mode: ThemeMode = isValidThemeMode(raw) ? raw : "SYSTEM";
      confirmedServerTheme = mode;
      applyNativeWindScheme(mode);
      persistLocalTheme(mode);
      set({ theme: mode, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  reset: () => {
    if (themeDebounceTimer) {
      clearTimeout(themeDebounceTimer);
      themeDebounceTimer = null;
    }
    if (themeAbortController) {
      themeAbortController.abort();
      themeAbortController = null;
    }
    confirmedServerTheme = null;
    applyNativeWindScheme("SYSTEM");
    void Promise.resolve(SecureStore.deleteItemAsync(THEME_STORAGE_KEY)).catch(() => {});
    set({ theme: "SYSTEM", isLoading: false });
  },
}));
