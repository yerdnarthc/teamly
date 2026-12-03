import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput } from "react-native";
import { useColorScheme } from "nativewind";
import Animated, {
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  EASE_OUT,
  SPRING_ACTIVE_CELL,
  TIMING_MICRO,
} from "@/constants/motion";
import { useThemeStore } from "@/stores/themeStore";

const OTP_LENGTH = 6;
const CELL_INDICES = [0, 1, 2, 3, 4, 5] as const;

interface OtpCellProps {
  digit: string;
  isActive: boolean;
  isFocused: boolean;
  hasError: boolean;
  isDark: boolean;
  reducedMotion: boolean;
}

function OtpCell({
  digit,
  isActive,
  isFocused,
  hasError,
  isDark,
  reducedMotion,
}: OtpCellProps) {
  const focusProgress = useSharedValue(isFocused && isActive ? 1 : 0);
  const errorProgress = useSharedValue(hasError ? 1 : 0);
  const activeScale = useSharedValue(1);
  const digitProgress = useSharedValue(digit ? 1 : 0);
  const caretOpacity = useSharedValue(0);

  const showCaret = isFocused && isActive && !digit;

  useEffect(() => {
    const target = isFocused && isActive ? 1 : 0;
    if (reducedMotion) {
      focusProgress.set(target);
      activeScale.set(1);
    } else {
      focusProgress.set(withTiming(target, TIMING_MICRO));
      activeScale.set(withSpring(target ? 1.04 : 1, SPRING_ACTIVE_CELL));
    }
  }, [activeScale, focusProgress, isActive, isFocused, reducedMotion]);

  useEffect(() => {
    const target = hasError ? 1 : 0;
    if (reducedMotion) {
      errorProgress.set(target);
    } else {
      errorProgress.set(withTiming(target, TIMING_MICRO));
    }
  }, [errorProgress, hasError, reducedMotion]);

  useEffect(() => {
    if (digit) {
      if (reducedMotion) {
        digitProgress.set(1);
      } else {
        digitProgress.set(0);
        digitProgress.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
      }
    } else {
      digitProgress.set(0);
    }
  }, [digit, digitProgress, reducedMotion]);

  useEffect(() => {
    if (!showCaret) {
      caretOpacity.set(0);
      return;
    }
    if (reducedMotion) {
      caretOpacity.set(0.85);
      return;
    }
    caretOpacity.set(1);
    caretOpacity.set(
      withRepeat(withTiming(0.15, { duration: 520, easing: EASE_OUT }), -1, true)
    );
    return () => {
      cancelAnimation(caretOpacity);
    };
  }, [caretOpacity, reducedMotion, showCaret]);

  const cellStyle = useAnimatedStyle(() => {
    const idleBg = isDark ? "#1e293b" : "#f1f5f9";
    const activeBg = isDark ? "#172554" : "#eff6ff";
    const errorBg = isDark ? "#4c0519" : "#fff1f2";

    const idleBorder = digit
      ? isDark
        ? "#334155"
        : "#cbd5e1"
      : "transparent";
    const activeBorder = isDark ? "#3b82f6" : "#2563eb";
    const errorBorder = isDark ? "#f43f5e" : "#e11d48";

    const baseBg = interpolateColor(
      focusProgress.get(),
      [0, 1],
      [idleBg, activeBg]
    );
    const backgroundColor = interpolateColor(
      errorProgress.get(),
      [0, 1],
      [baseBg, errorBg]
    );

    const baseBorder = interpolateColor(
      focusProgress.get(),
      [0, 1],
      [idleBorder, activeBorder]
    );
    const borderColor = interpolateColor(
      errorProgress.get(),
      [0, 1],
      [baseBorder, errorBorder]
    );

    return {
      backgroundColor,
      borderColor,
      transform: [{ scale: activeScale.get() }],
    };
  });

  const digitStyle = useAnimatedStyle(() => ({
    opacity: digitProgress.get(),
    transform: [
      { scale: reducedMotion ? 1 : 0.9 + digitProgress.get() * 0.1 },
    ],
  }));

  const caretStyle = useAnimatedStyle(() => ({
    opacity: caretOpacity.get(),
  }));

  return (
    <Animated.View
      className="flex-1 min-h-[56px] rounded-xl border-[1.5px] items-center justify-center"
      style={cellStyle}
    >
      {digit ? (
        <Animated.Text
          style={digitStyle}
          className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-50"
        >
          {digit}
        </Animated.Text>
      ) : showCaret ? (
        <Animated.View
          style={caretStyle}
          className="w-[2px] h-6 rounded-full bg-brand-600 dark:bg-brand-500"
        />
      ) : null}
    </Animated.View>
  );
}

interface OtpCodeInputProps {
  value: string;
  onChange: (code: string) => void;
  error?: string | null;
  editable?: boolean;
  onSubmitEditing?: () => void;
}

export function OtpCodeInput({
  value,
  onChange,
  error,
  editable = true,
  onSubmitEditing,
}: OtpCodeInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";
  const reducedMotion = Boolean(useReducedMotion());

  const activeIndex = Math.min(value.length, OTP_LENGTH - 1);
  const shakeX = useSharedValue(0);
  const errorOpacity = useSharedValue(error ? 1 : 0);
  const errorTranslateY = useSharedValue(0);
  const prevErrorRef = useRef<string | null | undefined>(null);

  useEffect(() => {
    if (error && error !== prevErrorRef.current) {
      if (!reducedMotion) {
        shakeX.set(
          withSequence(
            withTiming(-6, { duration: 45, easing: EASE_OUT }),
            withTiming(6, { duration: 55, easing: EASE_OUT }),
            withTiming(-4, { duration: 55, easing: EASE_OUT }),
            withTiming(4, { duration: 55, easing: EASE_OUT }),
            withTiming(0, { duration: 55, easing: EASE_OUT })
          )
        );
        errorOpacity.set(0);
        errorTranslateY.set(-4);
        errorOpacity.set(withTiming(1, TIMING_MICRO));
        errorTranslateY.set(withTiming(0, TIMING_MICRO));
      } else {
        errorOpacity.set(1);
        errorTranslateY.set(0);
      }
    } else if (!error) {
      errorOpacity.set(0);
    }
    prevErrorRef.current = error;
  }, [error, errorOpacity, errorTranslateY, reducedMotion, shakeX]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  const errorTextStyle = useAnimatedStyle(() => ({
    opacity: errorOpacity.get(),
    transform: [{ translateY: errorTranslateY.get() }],
  }));

  return (
    <View className="mb-4">
      <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 dark:text-slate-300 mb-2">
        6-Digit Verification Code
      </Text>
      <View className="relative">
        <Animated.View style={rowStyle} className="flex-row gap-2">
          {CELL_INDICES.map((index) => (
            <OtpCell
              key={index}
              digit={value[index] ?? ""}
              isActive={index === activeIndex}
              isFocused={isFocused}
              hasError={Boolean(error)}
              isDark={isDark}
              reducedMotion={reducedMotion}
            />
          ))}
        </Animated.View>

        <TextInput
          accessibilityLabel="6-digit verification code"
          value={value}
          onChangeText={(text) =>
            onChange(text.replace(/\D/g, "").slice(0, OTP_LENGTH))
          }
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          caretHidden
          selectionColor="transparent"
          editable={editable}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onSubmitEditing={onSubmitEditing}
          style={{ opacity: 0.01 }}
          className="absolute inset-0 z-10"
        />
      </View>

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
