import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { useColorScheme } from "nativewind";
import Animated, {
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { TeamlyLogo } from "@/components/TeamlyLogo";
import {
  DURATION_SPLASH_EXIT,
  EASE_OUT,
  SPRING_SPLASH_ENTER,
  TIMING_SPLASH_BACKDROP_IN,
  TIMING_SPLASH_ENTER,
  TIMING_SPLASH_EXIT,
  TIMING_SPLASH_PULSE,
} from "@/constants/motion";
import { useLoadingOverlayStore } from "@/stores/loadingOverlayStore";
import { useThemeStore } from "@/stores/themeStore";

const DURATION_SPLASH_ENTER_SETTLE = 320;

export function BrandLoadingOverlay() {
  const visible = useLoadingOverlayStore((state) => state.visible);
  const reason = useLoadingOverlayStore((state) => state.reason);
  const isReady = useLoadingOverlayStore((state) => state.isReady);
  const shownAt = useLoadingOverlayStore((state) => state.shownAt);
  const minDurationMs = useLoadingOverlayStore((state) => state.minDurationMs);
  const maxDurationMs = useLoadingOverlayStore((state) => state.maxDurationMs);
  const triggerId = useLoadingOverlayStore((state) => state.triggerId);
  const hide = useLoadingOverlayStore((state) => state.hide);

  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";
  const reducedMotion = useReducedMotion();

  const [dismissingTriggerId, setDismissingTriggerId] = useState<number | null>(
    null
  );
  const isDismissing = dismissingTriggerId === triggerId;

  const overlayOpacity = useSharedValue(1);
  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(1);
  const logoTranslateY = useSharedValue(0);

  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissedTriggerRef = useRef<number>(-1);

  const clearAllTimers = useCallback(() => {
    if (pulseTimerRef.current) {
      clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (readyTimerRef.current) {
      clearTimeout(readyTimerRef.current);
      readyTimerRef.current = null;
    }
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const beginDismiss = useCallback(
    (activeTriggerId: number) => {
      if (dismissedTriggerRef.current === activeTriggerId) {
        return;
      }
      dismissedTriggerRef.current = activeTriggerId;

      clearAllTimers();
      cancelAnimation(logoScale);
      cancelAnimation(logoOpacity);
      cancelAnimation(logoTranslateY);
      setDismissingTriggerId(activeTriggerId);

      overlayOpacity.set(withTiming(0, TIMING_SPLASH_EXIT));
      logoOpacity.set(withTiming(0, TIMING_SPLASH_EXIT));
      if (!reducedMotion) {
        logoScale.set(withTiming(1.24, TIMING_SPLASH_EXIT));
      }

      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        hide();
      }, DURATION_SPLASH_EXIT);
    },
    [
      clearAllTimers,
      hide,
      logoOpacity,
      logoScale,
      logoTranslateY,
      overlayOpacity,
      reducedMotion,
    ]
  );

  useEffect(() => {
    if (!visible) {
      clearAllTimers();
      cancelAnimation(overlayOpacity);
      cancelAnimation(logoOpacity);
      cancelAnimation(logoScale);
      cancelAnimation(logoTranslateY);
      return;
    }

    clearAllTimers();

    if (reason === "launch") {
      overlayOpacity.set(1);
    } else {
      overlayOpacity.set(0);
      overlayOpacity.set(withTiming(1, TIMING_SPLASH_BACKDROP_IN));
    }

    if (reducedMotion) {
      logoScale.set(1);
      logoTranslateY.set(0);
      logoOpacity.set(0);
      logoOpacity.set(withTiming(1, TIMING_SPLASH_ENTER));
    } else {
      logoOpacity.set(0);
      logoScale.set(0.72);
      logoTranslateY.set(18);

      logoOpacity.set(withTiming(1, TIMING_SPLASH_ENTER));
      logoScale.set(withSpring(1, SPRING_SPLASH_ENTER));
      logoTranslateY.set(
        withTiming(0, {
          duration: DURATION_SPLASH_ENTER_SETTLE,
          easing: EASE_OUT,
          reduceMotion: ReduceMotion.System,
        })
      );

      pulseTimerRef.current = setTimeout(() => {
        pulseTimerRef.current = null;
        logoScale.set(
          withRepeat(
            withSequence(
              withTiming(1.14, TIMING_SPLASH_PULSE),
              withTiming(0.95, TIMING_SPLASH_PULSE)
            ),
            -1,
            false
          )
        );
        logoOpacity.set(
          withRepeat(
            withSequence(
              withTiming(1, TIMING_SPLASH_PULSE),
              withTiming(0.82, TIMING_SPLASH_PULSE)
            ),
            -1,
            false
          )
        );
      }, DURATION_SPLASH_ENTER_SETTLE);
    }

    const activeTriggerId = triggerId;
    maxTimerRef.current = setTimeout(() => {
      maxTimerRef.current = null;
      beginDismiss(activeTriggerId);
    }, maxDurationMs);

    return () => {
      clearAllTimers();
      cancelAnimation(overlayOpacity);
      cancelAnimation(logoOpacity);
      cancelAnimation(logoScale);
      cancelAnimation(logoTranslateY);
    };
  }, [
    beginDismiss,
    clearAllTimers,
    logoOpacity,
    logoScale,
    logoTranslateY,
    maxDurationMs,
    overlayOpacity,
    reason,
    reducedMotion,
    triggerId,
    visible,
  ]);

  useEffect(() => {
    if (!visible || !isReady) {
      return;
    }

    if (readyTimerRef.current) {
      clearTimeout(readyTimerRef.current);
      readyTimerRef.current = null;
    }

    const remaining = Math.max(0, minDurationMs - (Date.now() - shownAt));
    const activeTriggerId = triggerId;

    readyTimerRef.current = setTimeout(() => {
      readyTimerRef.current = null;
      beginDismiss(activeTriggerId);
    }, remaining);

    return () => {
      if (readyTimerRef.current) {
        clearTimeout(readyTimerRef.current);
        readyTimerRef.current = null;
      }
    };
  }, [beginDismiss, isReady, minDurationMs, shownAt, triggerId, visible]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.get(),
  }));

  const logoAnimatedStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.get(),
    transform: [
      { translateY: logoTranslateY.get() },
      { scale: logoScale.get() },
    ],
  }));

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      testID="brand-loading-screen"
      pointerEvents={isDismissing ? "none" : "auto"}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Teamly"
      accessibilityViewIsModal={!isDismissing}
      accessibilityLiveRegion="polite"
      style={[
        styles.overlay,
        { backgroundColor: isDark ? "#090d16" : "#ffffff" },
        overlayAnimatedStyle,
      ]}
    >
      <Animated.View style={logoAnimatedStyle}>
        <TeamlyLogo variant="icon" height={88} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
    justifyContent: "center",
    alignItems: "center",
  },
});
