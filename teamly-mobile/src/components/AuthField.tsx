import React, { forwardRef, useState, type ComponentRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  type TextInputProps,
} from "react-native";
import { useColorScheme } from "nativewind";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  X,
  type LucideIcon,
} from "lucide-react-native";

export type AuthFieldRef = ComponentRef<typeof TextInput>;

interface AuthFieldProps extends Omit<TextInputProps, "className"> {
  label: string;
  icon: LucideIcon;
  error?: string | null;
  isPassword?: boolean;
}

export const AuthField = forwardRef<AuthFieldRef, AuthFieldProps>(
  function AuthField(
    {
      label,
      icon: Icon,
      error,
      isPassword = false,
      onFocus,
      onBlur,
      ...inputProps
    },
    ref
  ) {
    const [isFocused, setIsFocused] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === "dark";

    const ringClass = error
      ? "border-[1.5px] border-rose-600 dark:border-rose-500"
      : isFocused
        ? "border-[1.5px] border-brand-600 dark:border-brand-500"
        : "border-[1.5px] border-transparent";

    const iconColor = error
      ? "#e11d48"
      : isFocused
        ? isDark
          ? "#3b82f6"
          : "#2563eb"
        : isDark
          ? "#94a3b8"
          : "#64748b";

    return (
      <View className="mb-4">
        <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 dark:text-slate-300 mb-1.5">
          {label}
        </Text>
        <View
          className={`flex-row items-center min-h-[48px] rounded-xl pl-3.5 ${isPassword ? "pr-0" : "pr-3.5"} bg-slate-100 dark:bg-slate-800 ${ringClass}`}
        >
          <Icon size={18} color={iconColor} />
          <TextInput
            ref={ref}
            accessibilityLabel={label}
            {...inputProps}
            secureTextEntry={isPassword && !showPassword}
            placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
            onFocus={(e) => {
              setIsFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setIsFocused(false);
              onBlur?.(e);
            }}
            className="flex-1 py-3 px-2.5 text-base text-slate-900 dark:text-slate-50"
          />
          {isPassword && (
            <TouchableOpacity
              onPress={() => setShowPassword((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? "Hide password" : "Show password"
              }
              className="w-12 h-12 items-center justify-center"
            >
              {showPassword ? (
                <EyeOff size={18} color={isDark ? "#94a3b8" : "#64748b"} />
              ) : (
                <Eye size={18} color={isDark ? "#94a3b8" : "#64748b"} />
              )}
            </TouchableOpacity>
          )}
        </View>
        {error ? (
          <Text
            accessibilityLiveRegion="polite"
            className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1.5"
          >
            {error}
          </Text>
        ) : null}
      </View>
    );
  }
);

export function AuthErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="flex-row items-center bg-rose-50 dark:bg-rose-950/60 p-3.5 rounded-xl mb-5"
    >
      <AlertCircle size={18} color="#e11d48" />
      <Text className="text-xs font-medium text-rose-800 dark:text-rose-200 ml-2.5 flex-1">
        {message}
      </Text>
    </View>
  );
}

export function AuthSuccessBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  if (!message) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="flex-row items-center bg-emerald-50 dark:bg-emerald-950/60 p-3.5 rounded-xl mb-5"
    >
      <CheckCircle2 size={18} color={isDark ? "#4ade80" : "#16a34a"} />
      <Text className="text-xs font-medium text-emerald-900 dark:text-emerald-100 ml-2.5 flex-1">
        {message}
      </Text>
      {onDismiss ? (
        <TouchableOpacity
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss success message"
          className="min-w-[48px] min-h-[48px] -my-2 -mr-2 items-center justify-center"
        >
          <X size={16} color={isDark ? "#86efac" : "#15803d"} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
