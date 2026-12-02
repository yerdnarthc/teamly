import React, { useCallback, useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useColorScheme } from "nativewind";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BellRing, CalendarClock, X } from "lucide-react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { TIMING_MICRO } from "@/constants/motion";
import {
  useCaptureToastStore,
  type CaptureToastItem,
  type CaptureToastKind,
} from "@/stores/captureToastStore";
import { useThemeStore } from "@/stores/themeStore";

const AUTO_DISMISS_MS = 5000;

const TOAST_STYLES: Record<
  CaptureToastKind,
  {
    containerBg: string;
    iconTileBg: string;
    kickerText: string;
    pillBg: string;
    pillText: string;
    kicker: string;
    duePrefix: string;
    iconLight: string;
    iconDark: string;
  }
> = {
  created: {
    containerBg: "bg-emerald-50 dark:bg-slate-800",
    iconTileBg: "bg-emerald-600 dark:bg-emerald-500/20",
    kickerText: "text-emerald-700 dark:text-emerald-300",
    pillBg: "bg-emerald-100 dark:bg-emerald-500/20",
    pillText: "text-emerald-700 dark:text-emerald-300",
    kicker: "ASSIGNMENT CAPTURED",
    duePrefix: "Due",
    iconLight: "#ffffff",
    iconDark: "#34d399",
  },
  updated: {
    containerBg: "bg-amber-50 dark:bg-slate-800",
    iconTileBg: "bg-amber-500 dark:bg-amber-500/20",
    kickerText: "text-amber-700 dark:text-amber-300",
    pillBg: "bg-amber-100 dark:bg-amber-500/20",
    pillText: "text-amber-700 dark:text-amber-300",
    kicker: "DEADLINE SHIFTED",
    duePrefix: "Now due",
    iconLight: "#ffffff",
    iconDark: "#fbbf24",
  },
};

function formatDueAt(dueAt: string | null): string | null {
  if (!dueAt) return null;
  const parsed = new Date(dueAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatToastMeta(item: CaptureToastItem): string | null {
  const parts: string[] = [];
  if (item.subjectName) {
    parts.push(item.subjectName);
  }
  const formattedDue = formatDueAt(item.dueAt);
  if (formattedDue) {
    parts.push(`${TOAST_STYLES[item.kind].duePrefix} ${formattedDue}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function CaptureToastBanner() {
  const queue = useCaptureToastStore((state) => state.queue);
  const dismiss = useCaptureToastStore((state) => state.dismiss);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";
  const reducedMotion = useReducedMotion();

  const current = queue[0] ?? null;
  const currentId = current?.id ?? null;

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : -24);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearTimer();
    if (!currentId) {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      return;
    }

    opacity.set(0);
    opacity.set(withTiming(1, TIMING_MICRO));

    if (reducedMotion) {
      translateY.set(0);
    } else {
      translateY.set(-24);
      translateY.set(withTiming(0, TIMING_MICRO));
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      dismiss(currentId);
    }, AUTO_DISMISS_MS);

    return () => {
      clearTimer();
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
  }, [clearTimer, currentId, dismiss, opacity, reducedMotion, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  if (!current) {
    return null;
  }

  const style = TOAST_STYLES[current.kind];
  const metaText = formatToastMeta(current);
  const extraCount = queue.length - 1;
  const iconColor = isDark ? style.iconDark : style.iconLight;

  const handlePressCard = () => {
    clearTimer();
    const targetId = current.assignmentId;
    dismiss(current.id);
    if (targetId != null) {
      router.push(`/assignment/${targetId}`);
    }
  };

  const handleDismiss = () => {
    clearTimer();
    dismiss(current.id);
  };

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 40,
        paddingTop: insets.top + 8,
        paddingHorizontal: 16,
      }}
    >
      <Animated.View style={animatedStyle}>
        <Pressable
          testID="capture-toast-banner"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          onPress={handlePressCard}
          className={`${style.containerBg} rounded-[16px] p-3.5 flex-row items-center`}
        >
          <View
            className={`w-10 h-10 rounded-[10px] items-center justify-center mr-3 ${style.iconTileBg}`}
          >
            {current.kind === "created" ? (
              <BellRing size={18} color={iconColor} />
            ) : (
              <CalendarClock size={18} color={iconColor} />
            )}
          </View>

          <View className="flex-1 mr-1">
            <View className="flex-row items-center mb-0.5">
              <Text
                className={`font-mono text-[10px] font-bold uppercase tracking-wider ${style.kickerText}`}
              >
                {style.kicker}
              </Text>
              {extraCount > 0 ? (
                <View className={`ml-2 px-1.5 py-0.5 rounded-[8px] ${style.pillBg}`}>
                  <Text
                    testID="capture-toast-extra-count"
                    className={`font-mono text-[10px] font-semibold ${style.pillText}`}
                  >
                    +{extraCount}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text
              numberOfLines={1}
              className="text-sm font-bold text-slate-950 dark:text-slate-50"
            >
              {current.title}
            </Text>

            {metaText ? (
              <Text
                numberOfLines={1}
                className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-0.5"
              >
                {metaText}
              </Text>
            ) : null}
          </View>

          <Pressable
            testID="capture-toast-dismiss"
            accessibilityLabel="Dismiss notification"
            accessibilityRole="button"
            onPress={handleDismiss}
            hitSlop={4}
            className="w-12 h-12 rounded-[12px] items-center justify-center"
          >
            <X size={16} color={isDark ? "#94a3b8" : "#64748b"} />
          </Pressable>
        </Pressable>
      </Animated.View>
    </View>
  );
}
