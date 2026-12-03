import React, { useEffect, useRef, useState } from "react";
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
import { useLoadingOverlayStore } from "@/stores/loadingOverlayStore";
import { usePasswordResetStore } from "../src/stores/passwordResetStore";
import { resolveLoginError } from "@/utils/auth-errors";
import {
  AuthField,
  AuthErrorBanner,
  AuthSuccessBanner,
  type AuthFieldRef,
} from "../src/components/AuthField";
import { TeamlyLogo } from "../src/components/TeamlyLogo";

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const resetSuccessMessage = usePasswordResetStore(
    (state) => state.resetSuccessMessage
  );
  const clearResetSuccessMessage = usePasswordResetStore(
    (state) => state.clearResetSuccessMessage
  );
  const passwordRef = useRef<AuthFieldRef>(null);

  useEffect(() => {
    useLoadingOverlayStore.getState().markReady("sign-out");
  }, []);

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
    if (usePasswordResetStore.getState().resetSuccessMessage) {
      clearResetSuccessMessage();
    }
  };

  const handleLogin = async () => {
    if (usePasswordResetStore.getState().resetSuccessMessage) {
      clearResetSuccessMessage();
    }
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
    useLoadingOverlayStore.getState().show("sign-in");
    try {
      await login(cleanUsername, password);
      router.replace("/(tabs)");
    } catch (err: unknown) {
      useLoadingOverlayStore.getState().hide();
      const { formError: nextFormError, fieldErrors: nextFieldErrors } =
        resolveLoginError(err);
      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors);
      }
      setFormError(nextFormError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      className="flex-1 bg-white dark:bg-[#090d16]"
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "space-between",
            paddingHorizontal: 24,
            paddingTop: 12,
            paddingBottom: 24,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View>
            {/* Header */}
            <View className="mb-7">
              <View className="mb-4">
                <TeamlyLogo variant="icon" height={32} />
              </View>
              <Text className="text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Sign In
              </Text>
              <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
                Access your synced Teams coursework and study plan.
              </Text>
            </View>

            <AuthSuccessBanner
              message={resetSuccessMessage}
              onDismiss={clearResetSuccessMessage}
            />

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
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passwordRef.current?.focus()}
              placeholder="Enter username"
              editable={!loading}
            />

            <AuthField
              ref={passwordRef}
              label="Password"
              icon={Lock}
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                clearError("password");
              }}
              error={fieldErrors.password}
              isPassword
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleLogin}
              placeholder="Enter password"
              editable={!loading}
            />

            <View className="items-end -mt-2 mb-2">
              <TouchableOpacity
                onPress={() => {
                  setPassword("");
                  setFormError(null);
                  setFieldErrors({});
                  usePasswordResetStore.getState().resetFlow();
                  router.push("/forgot-password");
                }}
                accessibilityRole="button"
                className="min-h-[48px] justify-center px-1"
              >
                <Text className="text-xs font-semibold text-brand-600 dark:text-brand-500">
                  Forgot password?
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              accessibilityRole="button"
              className={`w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-xl items-center flex-row justify-center mt-2 ${loading ? "opacity-70" : ""}`}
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

          {/* Footer Switch */}
          <View className="flex-row justify-center items-center pt-6 mt-8">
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
