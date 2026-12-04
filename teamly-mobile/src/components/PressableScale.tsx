import React from "react";
import { Pressable, View, type PressableProps } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { TIMING_PRESS } from "@/constants/motion";

export type PressableHaptic = "none" | "selection" | "light" | "medium";

export function triggerPressableHaptic(haptic: PressableHaptic = "none") {
  if (haptic === "selection") {
    Haptics.selectionAsync?.()?.catch?.(() => {});
  } else if (haptic === "light") {
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } else if (haptic === "medium") {
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Medium)?.catch?.(() => {});
  }
}

interface PressableScaleProps
  extends Omit<PressableProps, "children" | "style"> {
  children: React.ReactNode;
  className?: string;
  containerClassName?: string;
  haptic?: PressableHaptic;
}

export function PressableScale({
  children,
  className,
  containerClassName,
  haptic = "none",
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={8}
      pressRetentionOffset={16}
      unstable_pressDelay={0}
      className={containerClassName}
      onPressIn={(event) => {
        if (!disabled) {
          triggerPressableHaptic(haptic);
          if (reducedMotion) {
            opacity.set(0.78);
          } else {
            scale.set(withTiming(0.97, TIMING_PRESS));
          }
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (reducedMotion) {
          opacity.set(1);
        } else {
          scale.set(withTiming(1, TIMING_PRESS));
        }
        onPressOut?.(event);
      }}
      {...rest}
    >
      <Animated.View style={animatedStyle}>
        <View className={className}>{children}</View>
      </Animated.View>
    </Pressable>
  );
}
