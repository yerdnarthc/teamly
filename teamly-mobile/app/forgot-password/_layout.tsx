import React from "react";
import { TouchableOpacity } from "react-native";
import { Stack, useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { useThemeStore } from "@/stores/themeStore";

export default function ForgotPasswordLayout() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";
  const headerBg = isDark ? "#090d16" : "#ffffff";
  const headerTint = isDark ? "#f8fafc" : "#090d16";

  return (
    <Stack
      screenOptions={{
        title: "",
        headerShown: true,
        headerShadowVisible: false,
        headerStyle: {
          backgroundColor: headerBg,
        },
        headerTintColor: headerTint,
        contentStyle: {
          backgroundColor: headerBg,
        },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerLeft: () => (
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Back to Sign In"
              className="min-w-[48px] min-h-[48px] items-start justify-center"
            >
              <ArrowLeft size={22} color={headerTint} />
            </TouchableOpacity>
          ),
        }}
      />
    </Stack>
  );
}
