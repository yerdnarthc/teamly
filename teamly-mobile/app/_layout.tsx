import "../global.css";
import React, { useEffect, useRef } from "react";
import { Appearance, AppState, type AppStateStatus, View } from "react-native";
import { Stack, DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import { BrandLoadingOverlay } from "../src/components/BrandLoadingOverlay";
import { CaptureToastBanner } from "../src/components/CaptureToastBanner";
import { queryClient } from "@/services/queryClient";
import { useNotificationCaptureBridge } from "@/hooks/useNotificationCaptureBridge";
import { useAuthStore } from "../src/stores/authStore";
import { useLoadingOverlayStore } from "../src/stores/loadingOverlayStore";
import { useThemeStore } from "../src/stores/themeStore";

const TeamlyDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: "#3b82f6",
    background: "#0f172a",
    card: "#0f172a",
    text: "#f8fafc",
    border: "#1e293b",
    notification: "#ef4444",
  },
};

const TeamlyLightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: "#2563eb",
    background: "#f8fafc",
    card: "#ffffff",
    text: "#0f172a",
    border: "#f1f5f9",
    notification: "#ef4444",
  },
};

export default function RootLayout() {
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isAuthLoading = useAuthStore((state) => state.isLoading);
  const theme = useThemeStore((state) => state.theme);
  const loadTheme = useThemeStore((state) => state.loadTheme);
  const { colorScheme, setColorScheme } = useColorScheme();
  const wasInBackgroundRef = useRef(false);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useNotificationCaptureBridge(isAuthenticated);

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      useLoadingOverlayStore.getState().markReady("launch");
    }
  }, [isAuthLoading, isAuthenticated]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState === "background") {
          wasInBackgroundRef.current = true;
          return;
        }
        if (nextState === "active" && wasInBackgroundRef.current) {
          wasInBackgroundRef.current = false;
          if (!useLoadingOverlayStore.getState().visible) {
            useLoadingOverlayStore.getState().show("resume");
          }
        }
      }
    );

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadTheme();
    }
  }, [isAuthenticated, loadTheme]);

  useEffect(() => {
    const nativeMode =
      theme === "SYSTEM" ? "unspecified" : theme === "DARK" ? "dark" : "light";
    setColorScheme(theme === "SYSTEM" ? "system" : theme === "DARK" ? "dark" : "light");

    // Defer native Appearance override so the UI button & NativeWind paint on the next frame
    const timer = setTimeout(() => {
      if (typeof Appearance.setColorScheme === "function") {
        try {
          Appearance.setColorScheme(nativeMode);
        } catch {
          // Ignore on platforms where native override isn't supported
        }
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [theme, setColorScheme]);

  const isDark = colorScheme === "dark" || theme === "DARK";
  const bgThemeColor = isDark ? "#0f172a" : "#f8fafc";

  return (
    <View style={{ flex: 1, backgroundColor: bgThemeColor }}>
      <SafeAreaProvider style={{ flex: 1, backgroundColor: bgThemeColor }}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={isDark ? TeamlyDarkTheme : TeamlyLightTheme}>
            <StatusBar style={isDark ? "light" : "dark"} />
            <View style={{ flex: 1, backgroundColor: bgThemeColor }}>
              <Stack
                screenOptions={{
                  headerShown: false,
                  headerStyle: {
                    backgroundColor: isDark ? "#0f172a" : "#ffffff",
                  },
                  headerTintColor: isDark ? "#f8fafc" : "#0f172a",
                  headerTitleStyle: {
                    fontWeight: "700",
                    color: isDark ? "#f8fafc" : "#0f172a",
                  },
                  contentStyle: {
                    backgroundColor: bgThemeColor,
                  },
                }}
              >
                <Stack.Screen
                  name="index"
                  options={{
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="(tabs)"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="login"
                  options={{
                    title: "",
                    headerShown: true,
                    headerShadowVisible: false,
                    headerStyle: {
                      backgroundColor: isDark ? "#090d16" : "#ffffff",
                    },
                    headerTintColor: isDark ? "#f8fafc" : "#0f172a",
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="register"
                  options={{
                    title: "",
                    headerShown: true,
                    headerShadowVisible: false,
                    headerStyle: {
                      backgroundColor: isDark ? "#090d16" : "#ffffff",
                    },
                    headerTintColor: isDark ? "#f8fafc" : "#0f172a",
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="forgot-password"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="assignment/[id]"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="assignment/[id]/edit"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="assignment/new"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="modal/filter"
                  options={{
                    presentation: "transparentModal",
                    animation: "fade",
                    headerShown: false,
                    contentStyle: { backgroundColor: "transparent" },
                  }}
                />
                <Stack.Screen
                  name="academic/index"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="sync/history"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="notifications/history"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="developer-tools"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
              </Stack>
              <CaptureToastBanner />
              <BrandLoadingOverlay />
            </View>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </View>
  );
}
