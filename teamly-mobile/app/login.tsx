import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { User, Lock, ArrowRight } from "lucide-react-native";
import { useAuthStore } from "../src/stores/authStore";
import { AuthField, AuthErrorBanner } from "../src/components/AuthField";

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    password?: string;
  }>({});

  const clearError = (field: "username" | "password") => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError(null);
  };

  const handleLogin = async () => {
    setFormError(null);
    const nextErrors: { username?: string; password?: string } = {};

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      nextErrors.username = "Enter your username.";
    }
    if (!password) {
      nextErrors.password = "Enter your password.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      await login(cleanUsername, password);
      router.replace("/(tabs)");
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      if (detail) {
        setFormError(detail);
      } else if (err.response) {
        setFormError("Invalid username or password. Please try again.");
      } else {
        setFormError(
          "Unable to reach the server. Check your connection and try again."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 20,
            paddingVertical: 24,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View className="mb-6">
            <Text className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Student Sign In
            </Text>
            <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              Sign in to access your assignments and study plan.
            </Text>
          </View>

          {/* Form Surface */}
          <View className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-none p-5">
            <AuthErrorBanner message={formError} />

            <AuthField
              label="Username"
              icon={User}
              value={username}
              onChangeText={(val) => {
                setUsername(val);
                clearError("username");
              }}
              error={fieldErrors.username}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              placeholder="Enter username"
              editable={!loading}
            />

            <AuthField
              label="Password"
              icon={Lock}
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                clearError("password");
              }}
              error={fieldErrors.password}
              isPassword
              returnKeyType="done"
              onSubmitEditing={handleLogin}
              placeholder="Enter password"
              editable={!loading}
            />

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              accessibilityRole="button"
              className={`w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-none items-center flex-row justify-center mt-2 ${loading ? "opacity-70" : ""}`}
            >
              {loading ? (
                <View className="h-6 justify-center">
                  <ActivityIndicator color="#ffffff" />
                </View>
              ) : (
                <View className="h-6 flex-row items-center justify-center">
                  <Text className="text-white font-semibold text-base mr-2">
                    Sign In
                  </Text>
                  <ArrowRight size={18} color="#ffffff" />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Navigation to Register */}
          <View className="flex-row justify-center items-center mt-6">
            <Text className="text-sm text-slate-600 dark:text-slate-400">
              Don&apos;t have an account?{" "}
            </Text>
            <TouchableOpacity
              onPress={() => router.replace("/register")}
              accessibilityRole="button"
              className="min-h-[48px] justify-center px-2"
            >
              <Text className="text-sm font-bold text-brand-600 dark:text-brand-500">
                Create one
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
