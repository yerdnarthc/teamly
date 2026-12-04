import React from "react";
import { Pressable, View, type PressableProps } from "react-native";
import * as Haptics from "expo-haptics";
import { useReducedMotion } from "react-native-reanimated";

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
  ...rest
}: PressableScaleProps) {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={8}
      pressRetentionOffset={16}
      unstable_pressDelay={0}
      className={containerClassName}
      style={({ pressed }) =>
        !disabled && pressed
          ? reducedMotion
            ? { opacity: 0.78 }
            : { opacity: 0.85, transform: [{ scale: 0.97 }] }
          : undefined
      }
      onPressIn={(event) => {
        if (!disabled) {
          triggerPressableHaptic(haptic);
        }
        onPressIn?.(event);
      }}
      {...rest}
    >
      <View className={className}>{children}</View>
    </Pressable>
  );
}
