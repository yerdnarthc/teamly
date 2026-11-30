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
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, ArrowRight } from "lucide-react-native";
import {
  AuthField,
  AuthErrorBanner,
  type AuthFieldRef,
} from "@/components/AuthField";
import { ForgotPasswordStepIndicator } from "@/components/ForgotPasswordStepIndicator";
import { PressableScale } from "@/components/PressableScale";
import { TeamlyLogo } from "@/components/TeamlyLogo";
import {
  forgotPasswordResetSchema,
  type ForgotPasswordResetValues,
} from "@/schemas/authSchema";
import { confirmPasswordReset } from "@/services/passwordResetService";
import { usePasswordResetStore } from "@/stores/passwordResetStore";

export default function ForgotPasswordResetScreen() {
  const router = useRouter();
  const resetToken = usePasswordResetStore((state) => state.resetToken);
  const resetSuccessMessage = usePasswordResetStore(
    (state) => state.resetSuccessMessage
  );
  const completeResetFlow = usePasswordResetStore(
    (state) => state.completeResetFlow
  );
  const confirmRef = useRef<AuthFieldRef>(null);
  const completedRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordResetValues>({
    resolver: zodResolver(forgotPasswordResetSchema),
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (!resetToken && !resetSuccessMessage && !completedRef.current) {
      router.replace("/forgot-password");
    }
  }, [resetToken, resetSuccessMessage, router]);

  if (!resetToken) {
    return null;
  }

  const onSubmit = async (values: ForgotPasswordResetValues) => {
    setFormError(null);
    setLoading(true);
    try {
      const response = await confirmPasswordReset(
        resetToken,
        values.newPassword
      );
      completedRef.current = true;
      completeResetFlow(response.detail);
      if (typeof router.dismissTo === "function") {
        router.dismissTo("/login");
      } else {
        router.replace("/login");
      }
    } catch (err: any) {
      const statusCode = err.response?.status;
      const data = err.response?.data;

      if (statusCode === 429) {
        setFormError(
          "Too many reset attempts. Please wait a bit and try again."
        );
      } else if (typeof statusCode === "number" && statusCode >= 500) {
        setFormError(
          "Teamly is having trouble right now. Please try again in a moment."
        );
      } else if (data) {
        const newPasswordErr = Array.isArray(data.new_password)
          ? data.new_password.map(String).join(" ")
          : typeof data.new_password === "string"
            ? data.new_password
            : null;
        if (newPasswordErr) {
          setError("newPassword", { message: newPasswordErr });
        } else if (typeof data.detail === "string") {
          setFormError(data.detail);
        } else {
          setFormError(
            "Unable to reset your password right now. Please try again."
          );
        }
      } else if (err?.code === "ECONNABORTED") {
        setFormError("Request timed out. Check your connection and try again.");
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
            <View className="mb-7">
              <View className="mb-4">
                <TeamlyLogo variant="icon" height={32} />
              </View>
              <ForgotPasswordStepIndicator currentStep={3} />
              <Text className="text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Set New Password
              </Text>
              <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
                Choose a strong password of at least 8 characters. Signing in
                again will be required on all devices.
              </Text>
            </View>

            <AuthErrorBanner message={formError} />

            <Controller
              control={control}
              name="newPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <AuthField
                  label="New Password"
                  icon={Lock}
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (formError) setFormError(null);
                  }}
                  onBlur={onBlur}
                  error={errors.newPassword?.message}
                  isPassword
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password-new"
                  textContentType="newPassword"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => confirmRef.current?.focus()}
                  placeholder="At least 8 characters"
                  editable={!loading}
                />
              )}
            />

            <Controller
              control={control}
              name="confirmPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <AuthField
                  ref={confirmRef}
                  label="Confirm Password"
                  icon={Lock}
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (formError) setFormError(null);
                  }}
                  onBlur={onBlur}
                  error={errors.confirmPassword?.message}
                  isPassword
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password-new"
                  textContentType="newPassword"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  placeholder="Re-enter your new password"
                  editable={!loading}
                />
              )}
            />

            <PressableScale
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
              disabled={loading}
              accessibilityLabel="Update Password"
              className={`w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-xl items-center flex-row justify-center mt-2 ${
                loading ? "opacity-70" : ""
              }`}
            >
              {loading ? (
                <View className="h-6 justify-center">
                  <ActivityIndicator color="#ffffff" />
                </View>
              ) : (
                <View className="h-6 flex-row items-center justify-center">
                  <Text className="text-white font-semibold text-base mr-2">
                    Update Password
                  </Text>
                  <ArrowRight size={18} color="#ffffff" />
                </View>
              )}
            </PressableScale>
          </View>

          <View className="flex-row justify-center items-center pt-6 mt-8">
            <Text className="text-sm text-slate-600 dark:text-slate-400">
              Need a fresh code?{" "}
            </Text>
            <TouchableOpacity
              onPress={() => {
                usePasswordResetStore.getState().resetFlow();
                router.replace("/forgot-password");
              }}
              accessibilityRole="button"
              className="min-h-[48px] justify-center px-2"
            >
              <Text className="text-sm font-bold text-brand-600 dark:text-brand-500">
                Start over
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
