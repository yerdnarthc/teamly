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

  const renderBackButton = (accessibilityLabel: string) => (
    <TouchableOpacity
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="min-w-[48px] min-h-[48px] items-start justify-center"
    >
      <ArrowLeft size={22} color={headerTint} />
    </TouchableOpacity>
  );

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
          headerLeft: () => renderBackButton("Back to Sign In"),
        }}
      />
      <Stack.Screen
        name="verify"
        options={{
          headerLeft: () => renderBackButton("Back to Email or Username"),
        }}
      />
      <Stack.Screen
        name="reset"
        options={{
          headerLeft: () => renderBackButton("Back to Verify Code"),
        }}
      />
    </Stack>
  );
}
