import React, { useEffect, useState } from "react";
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
import { ArrowRight, RotateCcw } from "lucide-react-native";
import { AuthErrorBanner, AuthSuccessBanner } from "@/components/AuthField";
import { ForgotPasswordStepIndicator } from "@/components/ForgotPasswordStepIndicator";
import { OtpCodeInput } from "@/components/OtpCodeInput";
import { PressableScale } from "@/components/PressableScale";
import { TeamlyLogo } from "@/components/TeamlyLogo";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import {
  forgotPasswordVerifySchema,
  type ForgotPasswordVerifyValues,
} from "@/schemas/authSchema";
import {
  requestPasswordReset,
  verifyPasswordResetCode,
} from "@/services/passwordResetService";
import { usePasswordResetStore } from "@/stores/passwordResetStore";

function computeRemainingSeconds(
  resendAvailableAt: number | null,
  now: number
): number {
  if (!resendAvailableAt) return 0;
  return Math.max(0, Math.ceil((resendAvailableAt - now) / 1000));
}

const ResendCountdownAction = React.memo(function ResendCountdownAction({
  resendAvailableAt,
  resending,
  loading,
  isDark,
  onResend,
}: {
  resendAvailableAt: number | null;
  resending: boolean;
  loading: boolean;
  isDark: boolean;
  onResend: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const remainingSeconds = computeRemainingSeconds(resendAvailableAt, now);

  useEffect(() => {
    if (!resendAvailableAt) return;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAvailableAt) {
        clearInterval(interval);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [resendAvailableAt]);

  return (
    <PressableScale
      haptic="selection"
      onPress={onResend}
      disabled={remainingSeconds > 0 || resending || loading}
      className={`w-full min-h-[48px] bg-slate-200 dark:bg-slate-800 py-3.5 px-5 rounded-xl items-center flex-row justify-center mt-3 ${
        remainingSeconds > 0 || resending || loading ? "opacity-60" : ""
      }`}
    >
      {resending ? (
        <ActivityIndicator color={isDark ? "#f8fafc" : "#090d16"} />
      ) : (
        <>
          <RotateCcw size={16} color={isDark ? "#94a3b8" : "#64748b"} />
          <Text
            className={`text-slate-900 dark:text-slate-100 font-semibold text-sm ml-2 ${
              remainingSeconds > 0 ? "font-mono" : ""
            }`}
          >
            {remainingSeconds > 0
              ? `Resend code in ${remainingSeconds}s`
              : "Resend code"}
          </Text>
        </>
      )}
    </PressableScale>
  );
});

export default function ForgotPasswordVerifyScreen() {
  const router = useRouter();
  const identifier = usePasswordResetStore((state) => state.identifier);
  const resetSuccessMessage = usePasswordResetStore(
    (state) => state.resetSuccessMessage
  );
  const resendAvailableAt = usePasswordResetStore(
    (state) => state.resendAvailableAt
  );
  const setRequestSubmitted = usePasswordResetStore(
    (state) => state.setRequestSubmitted
  );
  const setResetToken = usePasswordResetStore((state) => state.setResetToken);
  const isDark = useResolvedDark();

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<ForgotPasswordVerifyValues>({
    resolver: zodResolver(forgotPasswordVerifySchema),
    reValidateMode: "onSubmit",
    defaultValues: {
      code: "",
    },
  });

  useEffect(() => {
    if (!identifier && !resetSuccessMessage) {
      router.replace("/forgot-password");
    }
  }, [identifier, resetSuccessMessage, router]);

  if (!identifier) {
    return null;
  }

  const onSubmit = async (values: ForgotPasswordVerifyValues) => {
    setFormError(null);
    setCodeError(null);
    setResendSuccess(null);
    setLoading(true);
    try {
      const response = await verifyPasswordResetCode(identifier, values.code);
      setResetToken(response.reset_token);
      router.push("/forgot-password/reset");
    } catch (err: any) {
      const statusCode = err.response?.status;
      const data = err.response?.data;

      if (statusCode === 429) {
        setFormError(
          "Too many verification attempts. Please wait a bit and try again."
        );
      } else if (typeof statusCode === "number" && statusCode >= 500) {
        setFormError(
          "Teamly is having trouble right now. Please try again in a moment."
        );
      } else if (data) {
        const apiCodeErr = Array.isArray(data.code)
          ? String(data.code[0])
          : typeof data.code === "string"
            ? data.code
            : null;
        if (apiCodeErr) {
          setCodeError(apiCodeErr);
        } else if (typeof data.detail === "string") {
          setCodeError(data.detail);
        } else {
          setFormError(
            "Unable to verify your code right now. Please try again."
          );
        }
      } else if (err?.code === "ECONNABORTED") {
        setFormError(
          "Verification timed out. Check your connection and try again."
        );
      } else {
        setFormError(
          "Unable to reach the server. Check your connection and try again."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (computeRemainingSeconds(resendAvailableAt, Date.now()) > 0 || resending || loading) return;
    setFormError(null);
    setCodeError(null);
    setResendSuccess(null);
    setResending(true);
    try {
      await requestPasswordReset(identifier);
      setValue("code", "");
      clearErrors("code");
      setRequestSubmitted(identifier, 60);
      setResendSuccess("A new 6-digit verification code has been sent.");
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
      } else if (typeof data?.detail === "string") {
        setFormError(data.detail);
      } else if (!err.response) {
        setFormError(
          err?.code === "ECONNABORTED"
            ? "Request timed out. Check your connection and try again."
            : "Unable to reach the server. Check your connection and try again."
        );
      } else {
        setFormError(
          "Unable to resend the code right now. Please try again."
        );
      }
    } finally {
      setResending(false);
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
              <ForgotPasswordStepIndicator currentStep={2} />
              <Text className="text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Verify Code
              </Text>
              <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
                {identifier.includes("@")
                  ? "Enter the 6-digit code sent to "
                  : "Enter the 6-digit code sent to the email for "}
                <Text className="font-semibold text-slate-900 dark:text-slate-100">
                  {identifier}
                </Text>
                .
              </Text>
            </View>

            <AuthSuccessBanner
              message={resendSuccess}
              onDismiss={() => setResendSuccess(null)}
            />

            <AuthErrorBanner message={formError} />

            <Controller
              control={control}
              name="code"
              render={({ field: { onChange, value } }) => (
                <OtpCodeInput
                  value={value}
                  onChange={(nextCode) => {
                    onChange(nextCode);
                    clearErrors("code");
                    if (codeError) setCodeError(null);
                    if (formError) setFormError(null);
                    if (resendSuccess) setResendSuccess(null);
                  }}
                  error={codeError ?? errors.code?.message}
                  editable={!loading && !resending}
                  onSubmitEditing={() => {
                    void handleSubmit(onSubmit)();
                  }}
                />
              )}
            />

            <PressableScale
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
              disabled={loading || resending}
              accessibilityLabel="Verify Code"
              className={`w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-xl items-center flex-row justify-center mt-2 ${
                loading || resending ? "opacity-70" : ""
              }`}
            >
              {loading ? (
                <View className="h-6 justify-center">
                  <ActivityIndicator color="#ffffff" />
                </View>
              ) : (
                <View className="h-6 flex-row items-center justify-center">
                  <Text className="text-white font-semibold text-base mr-2">
                    Verify Code
                  </Text>
                  <ArrowRight size={18} color="#ffffff" />
                </View>
              )}
            </PressableScale>

            <ResendCountdownAction
              resendAvailableAt={resendAvailableAt}
              resending={resending}
              loading={loading}
              isDark={isDark}
              onResend={() => {
                void handleResend();
              }}
            />
          </View>

          <View className="flex-row justify-center items-center pt-6 mt-8">
            <Text className="text-sm text-slate-600 dark:text-slate-400">
              Entered the wrong email or username?{" "}
            </Text>
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="min-h-[48px] justify-center px-2"
            >
              <Text className="text-sm font-bold text-brand-600 dark:text-brand-500">
                Change
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
