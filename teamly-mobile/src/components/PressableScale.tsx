import React from "react";
import { Pressable, View, type PressableProps } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { TIMING_PRESS } from "@/constants/motion";

interface PressableScaleProps
  extends Omit<PressableProps, "children" | "style"> {
  children: React.ReactNode;
  className?: string;
  containerClassName?: string;
}

export function PressableScale({
  children,
  className,
  containerClassName,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={8}
      pressRetentionOffset={16}
      className={containerClassName}
      onPressIn={(event) => {
        if (!disabled && !reducedMotion) {
          scale.set(withTiming(0.97, TIMING_PRESS));
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (!reducedMotion) {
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
