import React, { forwardRef, useEffect, useState, type ComponentRef } from "react";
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
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { EASE_OUT, TIMING_MICRO } from "@/constants/motion";
import { useThemeStore } from "@/stores/themeStore";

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
    const theme = useThemeStore((state) => state.theme);
    const isDark = colorScheme === "dark" || theme === "DARK";
    const reducedMotion = Boolean(useReducedMotion());

    const focusProgress = useSharedValue(0);
    const errorProgress = useSharedValue(error ? 1 : 0);
    const errorOpacity = useSharedValue(error ? 1 : 0);
    const errorTranslateY = useSharedValue(0);

    useEffect(() => {
      const target = isFocused ? 1 : 0;
      if (reducedMotion) {
        focusProgress.set(target);
      } else {
        focusProgress.set(withTiming(target, TIMING_MICRO));
      }
    }, [focusProgress, isFocused, reducedMotion]);

    useEffect(() => {
      const hasErr = Boolean(error);
      const target = hasErr ? 1 : 0;
      if (reducedMotion) {
        errorProgress.set(target);
        errorOpacity.set(target);
        errorTranslateY.set(0);
      } else {
        errorProgress.set(withTiming(target, TIMING_MICRO));
        if (hasErr) {
          errorOpacity.set(0);
          errorTranslateY.set(-4);
          errorOpacity.set(withTiming(1, TIMING_MICRO));
          errorTranslateY.set(withTiming(0, TIMING_MICRO));
        } else {
          errorOpacity.set(0);
        }
      }
    }, [error, errorOpacity, errorProgress, errorTranslateY, reducedMotion]);

    const containerStyle = useAnimatedStyle(() => {
      const idleBg = isDark ? "#1e293b" : "#f1f5f9";
      const focusBg = isDark ? "#172554" : "#f8fafc";
      const errBg = isDark ? "#4c0519" : "#fff1f2";

      const focusBorder = isDark ? "#3b82f6" : "#2563eb";
      const errBorder = isDark ? "#f43f5e" : "#e11d48";

      const baseBg = interpolateColor(
        focusProgress.get(),
        [0, 1],
        [idleBg, focusBg]
      );
      const backgroundColor = interpolateColor(
        errorProgress.get(),
        [0, 1],
        [baseBg, errBg]
      );

      const baseBorder = interpolateColor(
        focusProgress.get(),
        [0, 1],
        ["transparent", focusBorder]
      );
      const borderColor = interpolateColor(
        errorProgress.get(),
        [0, 1],
        [baseBorder, errBorder]
      );

      return { backgroundColor, borderColor };
    });

    const errorTextStyle = useAnimatedStyle(() => ({
      opacity: errorOpacity.get(),
      transform: [{ translateY: errorTranslateY.get() }],
    }));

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
        <Animated.View
          style={containerStyle}
          className={`flex-row items-center min-h-[48px] rounded-xl border-[1.5px] pl-3.5 ${isPassword ? "pr-0" : "pr-3.5"}`}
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
        </Animated.View>
        {error ? (
          <Animated.View style={errorTextStyle}>
            <Text
              accessibilityLiveRegion="polite"
              className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1.5"
            >
              {error}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    );
  }
);

function AnimatedBanner({
  message,
  className,
  children,
}: {
  message: string;
  className: string;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : -6);
  const scale = useSharedValue(reducedMotion ? 1 : 0.98);

  useEffect(() => {
    opacity.set(0);
    opacity.set(withTiming(1, { duration: 200, easing: EASE_OUT }));
    if (reducedMotion) {
      translateY.set(0);
      scale.set(1);
    } else {
      translateY.set(-6);
      scale.set(0.98);
      translateY.set(withTiming(0, { duration: 200, easing: EASE_OUT }));
      scale.set(withTiming(1, { duration: 200, easing: EASE_OUT }));
    }
  }, [message, opacity, reducedMotion, scale, translateY]);

  const bannerStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }, { scale: scale.get() }],
  }));

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={bannerStyle}
      className={className}
    >
      {children}
    </Animated.View>
  );
}

export function AuthErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <AnimatedBanner
      message={message}
      className="flex-row items-center bg-rose-50 dark:bg-rose-950/60 p-3.5 rounded-xl mb-5"
    >
      <AlertCircle size={18} color="#e11d48" />
      <Text className="text-xs font-medium text-rose-800 dark:text-rose-200 ml-2.5 flex-1">
        {message}
      </Text>
    </AnimatedBanner>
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
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  if (!message) return null;

  return (
    <AnimatedBanner
      message={message}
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
    </AnimatedBanner>
  );
}
