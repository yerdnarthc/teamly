import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AlertTriangle, Info } from "lucide-react-native";
import { useShallow } from "zustand/react/shallow";
import { PressableScale, type PressableHaptic } from "@/components/PressableScale";
import {
  DURATION_MICRO,
  SPRING_ACTIVE_CELL,
  TIMING_MICRO,
} from "@/constants/motion";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import {
  type DialogButton,
  type DialogButtonStyle,
  useDialogStore,
} from "@/stores/dialogStore";

const BUTTON_STYLE_CONFIG: Record<
  DialogButtonStyle,
  { haptic: PressableHaptic; surface: string; text: string }
> = {
  destructive: {
    haptic: "medium",
    surface: "bg-rose-600",
    text: "text-white",
  },
  cancel: {
    haptic: "selection",
    surface: "bg-slate-200 dark:bg-slate-800",
    text: "text-[#090d16] dark:text-[#f8fafc]",
  },
  default: {
    haptic: "light",
    surface: "bg-blue-600",
    text: "text-white",
  },
};

export function AppDialogHost() {
  const { visible, title, message, tone, buttons, cancelable, hide } =
    useDialogStore(
      useShallow((state) => ({
        visible: state.visible,
        title: state.title,
        message: state.message,
        tone: state.tone,
        buttons: state.buttons,
        cancelable: state.cancelable,
        hide: state.hide,
      }))
    );

  const isDark = useResolvedDark();
  const reducedMotion = Boolean(useReducedMotion());
  const [mounted, setMounted] = useState(visible);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (visible && !mounted) {
    setMounted(true);
  } else if (!visible && mounted && reducedMotion) {
    setMounted(false);
  }

  const backdropOpacity = useSharedValue(visible ? 1 : 0);
  const cardOpacity = useSharedValue(visible ? 1 : 0);
  const cardScale = useSharedValue(visible ? 1 : 0.94);
  const cardTranslateY = useSharedValue(visible ? 0 : 8);

  useEffect(() => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (visible) {
      if (reducedMotion) {
        backdropOpacity.set(1);
        cardOpacity.set(1);
        cardScale.set(1);
        cardTranslateY.set(0);
      } else {
        backdropOpacity.set(0);
        cardOpacity.set(0);
        cardScale.set(0.94);
        cardTranslateY.set(8);
        backdropOpacity.set(withTiming(1, TIMING_MICRO));
        cardOpacity.set(withTiming(1, TIMING_MICRO));
        cardScale.set(withSpring(1, SPRING_ACTIVE_CELL));
        cardTranslateY.set(withTiming(0, TIMING_MICRO));
      }
      return;
    }

    if (!mounted) return;

    if (reducedMotion) {
      backdropOpacity.set(0);
      cardOpacity.set(0);
      return;
    }

    backdropOpacity.set(withTiming(0, TIMING_MICRO));
    cardOpacity.set(withTiming(0, TIMING_MICRO));
    cardScale.set(withTiming(0.96, TIMING_MICRO));
    cardTranslateY.set(withTiming(6, TIMING_MICRO));
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      setMounted(false);
    }, DURATION_MICRO);
  }, [
    backdropOpacity,
    cardOpacity,
    cardScale,
    cardTranslateY,
    mounted,
    reducedMotion,
    visible,
  ]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }
      cancelAnimation(backdropOpacity);
      cancelAnimation(cardOpacity);
      cancelAnimation(cardScale);
      cancelAnimation(cardTranslateY);
    };
  }, [backdropOpacity, cardOpacity, cardScale, cardTranslateY]);

  const handleDismiss = useCallback(() => {
    if (!cancelable) return;
    hide();
    const cancelBtn = buttons.find((btn) => btn.style === "cancel");
    cancelBtn?.onPress?.();
  }, [buttons, cancelable, hide]);

  const handleButtonPress = useCallback(
    (button: DialogButton) => {
      hide();
      button.onPress?.();
    },
    [hide]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [
      { translateY: cardTranslateY.get() },
      { scale: cardScale.get() },
    ],
  }));

  if (!mounted) {
    return null;
  }

  const isRowLayout = buttons.length <= 2;

  return (
    <Modal
      testID="app-dialog-modal"
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View
        accessibilityViewIsModal
        className="flex-1 justify-center items-center px-6"
      >
        <Animated.View
          style={backdropStyle}
          className="absolute inset-0 bg-slate-950/45 dark:bg-black/65"
        >
          <Pressable
            testID="app-dialog-backdrop"
            accessibilityLabel="Dismiss dialog"
            onPress={handleDismiss}
            className="flex-1"
          />
        </Animated.View>

        <Animated.View
          testID="app-dialog-card"
          accessibilityRole="alert"
          style={cardStyle}
          className="w-full max-w-[360px] bg-white dark:bg-slate-900 rounded-[16px] p-6"
        >
          <View
            testID="app-dialog-icon-tile"
            className={`w-10 h-10 rounded-[8px] items-center justify-center mb-3 ${
              tone === "danger"
                ? "bg-rose-50 dark:bg-rose-950/60"
                : "bg-blue-50 dark:bg-blue-950/60"
            }`}
          >
            {tone === "danger" ? (
              <AlertTriangle size={20} color="#e11d48" />
            ) : (
              <Info size={20} color={isDark ? "#60a5fa" : "#2563eb"} />
            )}
          </View>

          <Text
            testID="app-dialog-title"
            className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]"
          >
            {title}
          </Text>

          {message ? (
            <Text
              testID="app-dialog-message"
              className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-5"
            >
              {message}
            </Text>
          ) : null}

          <View
            className={`mt-5 gap-2 ${
              isRowLayout ? "flex-row" : "flex-col"
            }`}
          >
            {buttons.map((button, index) => {
              const cfg = BUTTON_STYLE_CONFIG[button.style ?? "default"];
              return (
                <PressableScale
                  key={`${button.text}-${index}`}
                  testID={`app-dialog-btn-${index}`}
                  haptic={cfg.haptic}
                  onPress={() => handleButtonPress(button)}
                  containerClassName={isRowLayout ? "flex-1" : "w-full"}
                  className={`min-h-[48px] px-4 py-3 rounded-[12px] items-center justify-center ${cfg.surface}`}
                >
                  <Text className={`text-sm font-semibold ${cfg.text}`}>
                    {button.text}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
