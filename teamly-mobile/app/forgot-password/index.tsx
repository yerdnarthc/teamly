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
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, ArrowRight } from "lucide-react-native";
import { AuthField, AuthErrorBanner } from "@/components/AuthField";
import { ForgotPasswordStepIndicator } from "@/components/ForgotPasswordStepIndicator";
import { PressableScale } from "@/components/PressableScale";
import { TeamlyLogo } from "@/components/TeamlyLogo";
import {
  forgotPasswordRequestSchema,
  type ForgotPasswordRequestValues,
} from "@/schemas/authSchema";
import { requestPasswordReset } from "@/services/passwordResetService";
import { usePasswordResetStore } from "@/stores/passwordResetStore";

export default function ForgotPasswordRequestScreen() {
  const router = useRouter();
  const storedIdentifier = usePasswordResetStore((state) => state.identifier);
  const setRequestSubmitted = usePasswordResetStore(
    (state) => state.setRequestSubmitted
  );

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordRequestValues>({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: {
      identifier: storedIdentifier ?? "",
    },
  });

  const onSubmit = async (values: ForgotPasswordRequestValues) => {
    setFormError(null);
    setLoading(true);
    try {
      await requestPasswordReset(values.identifier);
      setRequestSubmitted(values.identifier, 60);
      router.push("/forgot-password/verify");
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
        const identifierErr = Array.isArray(data.identifier)
          ? String(data.identifier[0])
          : typeof data.identifier === "string"
            ? data.identifier
            : null;
        if (identifierErr) {
          setError("identifier", { message: identifierErr });
        } else if (typeof data.detail === "string") {
          setFormError(data.detail);
        } else {
          setFormError(
            "Unable to request a reset code right now. Please try again."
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
              <ForgotPasswordStepIndicator currentStep={1} />
              <Text className="text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Reset Password
              </Text>
              <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
                Enter your student email or username to receive a 6-digit
                verification code.
              </Text>
            </View>

            <AuthErrorBanner message={formError} />

            <Controller
              control={control}
              name="identifier"
              render={({ field: { onChange, onBlur, value } }) => (
                <AuthField
                  label="Email or Username"
                  icon={Mail}
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (formError) setFormError(null);
                  }}
                  onBlur={onBlur}
                  error={errors.identifier?.message}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  placeholder="student@university.edu or username"
                  editable={!loading}
                />
              )}
            />

            <PressableScale
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
              disabled={loading}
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
                    Send Reset Code
                  </Text>
                  <ArrowRight size={18} color="#ffffff" />
                </View>
              )}
            </PressableScale>
          </View>

          <View className="flex-row justify-center items-center pt-6 mt-8">
            <Text className="text-sm text-slate-600 dark:text-slate-400">
              Remember your password?{" "}
            </Text>
            <TouchableOpacity
              onPress={() => {
                usePasswordResetStore.getState().resetFlow();
                router.replace("/login");
              }}
              accessibilityRole="button"
              className="min-h-[48px] justify-center px-2"
            >
              <Text className="text-sm font-bold text-brand-600 dark:text-brand-500">
                Sign In
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
