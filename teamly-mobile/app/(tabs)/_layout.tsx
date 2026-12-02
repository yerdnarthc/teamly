import React from "react";
import { View, ActivityIndicator } from "react-native";
import { Tabs, Redirect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckSquare, Calendar, Sparkles, User } from "lucide-react-native";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import { useAuthStore } from "../../src/stores/authStore";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const isDark = useResolvedDark();
  const canvasColor = isDark ? "#090d16" : "#f1f5f9";
  const surfaceColor = isDark ? "#0f172a" : "#ffffff";
  const inkColor = isDark ? "#f8fafc" : "#090d16";

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  // Ensure comfortable bottom padding on devices with home gestures / physical navigation bar
  const bottomPadding = Math.max(insets.bottom, 12);
  const tabHeight = 56 + bottomPadding;

  // Protect tabs from unauthenticated access
  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: canvasColor,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: canvasColor }}>
      <Tabs
        screenListeners={{
          tabPress: () => {
            Haptics.selectionAsync?.()?.catch?.(() => {});
          },
        }}
        screenOptions={{
          headerShown: true,
          freezeOnBlur: true,
          animation: "none",
          sceneStyle: {
            backgroundColor: canvasColor,
          },
          headerStyle: {
            backgroundColor: surfaceColor,
            elevation: 0,
            shadowOpacity: 0,
            borderBottomWidth: 0,
          },
          headerTitleStyle: {
            fontWeight: "700",
            fontSize: 18,
            color: inkColor,
          },
          headerTintColor: inkColor,
          tabBarActiveTintColor: isDark ? "#3b82f6" : "#2563eb",
          tabBarInactiveTintColor: isDark ? "#94a3b8" : "#64748b",
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: "600",
            marginBottom: 4,
          },
          tabBarStyle: {
            backgroundColor: surfaceColor,
            borderTopWidth: 0,
            elevation: 0,
            shadowOpacity: 0,
            height: tabHeight,
            paddingTop: 8,
            paddingBottom: bottomPadding,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Assignments",
            headerTitle: "My Assignments",
            tabBarIcon: ({ color, size }) => <CheckSquare size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="upcoming"
          options={{
            title: "Upcoming",
            headerTitle: "Upcoming Deadlines",
            tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="assistant"
          options={{
            title: "AI Study",
            headerTitle: "AI Assistant",
            tabBarIcon: ({ color, size }) => <Sparkles size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: "Profile",
            headerTitle: "Student Profile",
            tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
          }}
        />
      </Tabs>
    </View>
  );
}
