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
import { User, Mail, Lock, ArrowRight } from "lucide-react-native";
import { useAuthStore } from "../src/stores/authStore";
import { AuthField, AuthErrorBanner } from "../src/components/AuthField";

type FieldErrors = {
  username?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

const firstError = (value: unknown): string | undefined => {
  if (Array.isArray(value) && value.length > 0) return String(value[0]);
  if (typeof value === "string" && value.length > 0) return value;
  return undefined;
};

export default function RegisterScreen() {
  const router = useRouter();
  const register = useAuthStore((state) => state.register);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const clearFieldError = (field: keyof FieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleRegister = async () => {
    setErrorMessage(null);
    const nextErrors: FieldErrors = {};

    const cleanUsername = username.trim();
    const cleanEmail = email.trim();

    if (!cleanUsername) {
      nextErrors.username = "Enter a username.";
    } else if (cleanUsername.length < 3) {
      nextErrors.username = "Username must be at least 3 characters.";
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail) {
      nextErrors.email = "Enter your student email address.";
    } else if (!emailRegex.test(cleanEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Enter a password.";
    } else if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Re-enter your password.";
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      await register(cleanUsername, cleanEmail, password);
      router.replace("/(tabs)");
    } catch (err: any) {
      const data = err.response?.data;
      if (data) {
        if (typeof data === "string") {
          setErrorMessage(data);
        } else {
          const serverFields: FieldErrors = {};
          for (const key of ["username", "email", "password"] as const) {
            const msg = firstError(data[key]);
            if (msg) serverFields[key] = msg;
          }
          if (Object.keys(serverFields).length > 0) {
            setFieldErrors(serverFields);
          }

          const bannerMsg =
            firstError(data.non_field_errors) ?? firstError(data.detail);
          if (bannerMsg) {
            setErrorMessage(bannerMsg);
          } else if (Object.keys(serverFields).length === 0) {
            setErrorMessage(
              "Registration failed. Check your information and try again."
            );
          }
        }
      } else {
        setErrorMessage(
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
              Create Student Account
            </Text>
            <Text className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              Join Teamly to organize synced coursework and track deadlines.
            </Text>
          </View>

          {/* Form Surface */}
          <View className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-none p-5">
            <AuthErrorBanner message={errorMessage} />

            <AuthField
              label="Username *"
              icon={User}
              value={username}
              onChangeText={(val) => {
                setUsername(val);
                clearFieldError("username");
              }}
              error={fieldErrors.username}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              placeholder="e.g. jdoe2026"
              editable={!loading}
            />

            <AuthField
              label="Student Email *"
              icon={Mail}
              value={email}
              onChangeText={(val) => {
                setEmail(val);
                clearFieldError("email");
              }}
              error={fieldErrors.email}
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
              returnKeyType="next"
              placeholder="student@university.edu"
              editable={!loading}
            />

            <AuthField
              label="Password (min. 8 characters) *"
              icon={Lock}
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                clearFieldError("password");
              }}
              error={fieldErrors.password}
              isPassword
              returnKeyType="next"
              placeholder="At least 8 characters"
              editable={!loading}
            />

            <AuthField
              label="Confirm Password *"
              icon={Lock}
              value={confirmPassword}
              onChangeText={(val) => {
                setConfirmPassword(val);
                clearFieldError("confirmPassword");
              }}
              error={fieldErrors.confirmPassword}
              isPassword
              returnKeyType="done"
              onSubmitEditing={handleRegister}
              placeholder="Re-enter password"
              editable={!loading}
            />

            <TouchableOpacity
              onPress={handleRegister}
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
                    Create Account
                  </Text>
                  <ArrowRight size={18} color="#ffffff" />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Navigation to Sign In */}
          <View className="flex-row justify-center items-center mt-6">
            <Text className="text-sm text-slate-600 dark:text-slate-400">
              Already have an account?{" "}
            </Text>
            <TouchableOpacity
              onPress={() => router.replace("/login")}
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
