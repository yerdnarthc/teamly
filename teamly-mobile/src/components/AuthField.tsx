import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  type TextInputProps,
} from "react-native";
import { useColorScheme } from "nativewind";
import { AlertCircle, Eye, EyeOff, type LucideIcon } from "lucide-react-native";

interface AuthFieldProps extends Omit<TextInputProps, "className"> {
  label: string;
  icon: LucideIcon;
  error?: string | null;
  isPassword?: boolean;
}

export function AuthField({
  label,
  icon: Icon,
  error,
  isPassword = false,
  onFocus,
  onBlur,
  ...inputProps
}: AuthFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const borderClass = error
    ? "border-rose-600 dark:border-rose-500"
    : isFocused
      ? "border-brand-600 dark:border-brand-500"
      : "border-slate-300 dark:border-slate-700";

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
        className={`flex-row items-center min-h-[48px] border rounded-none pl-3.5 ${isPassword ? "pr-0" : "pr-3.5"} bg-slate-50 dark:bg-slate-800 ${borderClass}`}
      >
        <Icon size={18} color={iconColor} />
        <TextInput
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
            accessibilityLabel={showPassword ? "Hide password" : "Show password"}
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
        <Text className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function AuthErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center bg-rose-50 dark:bg-rose-950/60 p-3.5 rounded-none mb-5 border border-rose-300 dark:border-rose-800"
    >
      <AlertCircle size={18} color="#e11d48" />
      <Text className="text-xs font-medium text-rose-800 dark:text-rose-200 ml-2.5 flex-1">
        {message}
      </Text>
    </View>
  );
}
