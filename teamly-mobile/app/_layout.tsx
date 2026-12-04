import "../global.css";
import React, { useEffect, useLayoutEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Stack, DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
import { useFonts } from "expo-font";
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_600SemiBold,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";
import { QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TIMING_MICRO } from "@/constants/motion";
import { AppDialogHost } from "@/components/AppDialogHost";
import { BrandLoadingOverlay } from "../src/components/BrandLoadingOverlay";
import { CaptureToastBanner } from "../src/components/CaptureToastBanner";
import { queryClient, setupQueryLifecycle } from "@/services/queryClient";
import { useNotificationCaptureBridge } from "@/hooks/useNotificationCaptureBridge";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import { useAuthStore } from "../src/stores/authStore";
import { useLoadingOverlayStore } from "../src/stores/loadingOverlayStore";
import { useThemeStore } from "../src/stores/themeStore";

const TeamlyDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: "#3b82f6",
    background: "#090d16",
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
    background: "#f1f5f9",
    card: "#ffffff",
    text: "#090d16",
    border: "#f1f5f9",
    notification: "#ef4444",
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_600SemiBold,
    Roboto_700Bold,
  });
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isAuthLoading = useAuthStore((state) => state.isLoading);
  const isThemeLoading = useThemeStore((state) => state.isLoading);
  const hydrateLocalTheme = useThemeStore((state) => state.hydrateLocalTheme);
  const loadTheme = useThemeStore((state) => state.loadTheme);

  useEffect(() => {
    void hydrateLocalTheme();
    void checkAuth();
  }, [checkAuth, hydrateLocalTheme]);

  useEffect(() => setupQueryLifecycle(), []);

  useNotificationCaptureBridge(isAuthenticated);
  usePushNotifications(isAuthenticated);

  useEffect(() => {
    if (!isAuthLoading && (fontsLoaded || fontError)) {
      useLoadingOverlayStore.getState().markReady("launch");
    }
  }, [isAuthLoading, fontsLoaded, fontError]);

  useEffect(() => {
    if (isAuthenticated) {
      loadTheme();
    }
  }, [isAuthenticated, loadTheme]);

  const isDark = useResolvedDark();
  const bgThemeColor = isDark ? "#090d16" : "#f1f5f9";
  const prevBgColorRef = useRef(bgThemeColor);
  const fadeOpacity = useSharedValue(0);
  const fadeColor = useSharedValue(bgThemeColor);

  useLayoutEffect(() => {
    if (prevBgColorRef.current !== bgThemeColor) {
      const prevBg = prevBgColorRef.current;
      prevBgColorRef.current = bgThemeColor;
      if (isThemeLoading) return;
      fadeColor.value = prevBg;
      fadeOpacity.value = 0.55;
      requestAnimationFrame(() => {
        fadeOpacity.value = withTiming(0, TIMING_MICRO);
      });
    }
  }, [bgThemeColor, isThemeLoading, fadeColor, fadeOpacity]);

  const themeFadeStyle = useAnimatedStyle(() => ({
    opacity: fadeOpacity.value,
    backgroundColor: fadeColor.value,
  }));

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
                    presentation: "modal",
                    headerShown: false,
                    contentStyle: { backgroundColor: bgThemeColor },
                  }}
                />
                <Stack.Screen
                  name="modal/filter"
                  options={{
                    presentation: "formSheet",
                    sheetGrabberVisible: true,
                    sheetAllowedDetents: [0.75, 1.0],
                    sheetCornerRadius: 16,
                    headerShown: false,
                    contentStyle: { backgroundColor: isDark ? "#0f172a" : "#ffffff" },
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
              <AppDialogHost />
              <BrandLoadingOverlay />
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, themeFadeStyle]}
              />
            </View>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </View>
  );
}
