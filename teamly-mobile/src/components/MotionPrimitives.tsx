import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableProps,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  triggerPressableHaptic,
  type PressableHaptic,
} from "@/components/PressableScale";
import {
  EASE_IN_OUT,
  SPRING_CHECK,
  TIMING_MICRO,
  TIMING_PRESS,
  TIMING_PROGRESS,
} from "@/constants/motion";

const TIMING_SEGMENT = {
  duration: 200,
  easing: EASE_IN_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

const TIMING_SKELETON = {
  duration: 900,
  easing: EASE_IN_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

const TIMING_SPIN = {
  duration: 900,
  easing: Easing.linear,
  reduceMotion: ReduceMotion.System,
} as const;

interface AnimatedStatusBannerProps {
  transitionKey: string;
  className?: string;
  testID?: string;
  accessibilityRole?: "alert" | "summary";
  children: React.ReactNode;
}

export function AnimatedStatusBanner({
  transitionKey,
  className,
  testID,
  accessibilityRole = "alert",
  children,
}: AnimatedStatusBannerProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : -6);
  const scale = useSharedValue(reducedMotion ? 1 : 0.98);

  useEffect(() => {
    opacity.set(0);
    opacity.set(withTiming(1, TIMING_MICRO));
    if (reducedMotion) {
      translateY.set(0);
      scale.set(1);
    } else {
      translateY.set(-6);
      scale.set(0.98);
      translateY.set(withTiming(0, TIMING_MICRO));
      scale.set(withTiming(1, TIMING_MICRO));
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      cancelAnimation(scale);
    };
  }, [opacity, reducedMotion, scale, transitionKey, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }, { scale: scale.get() }],
  }));

  return (
    <Animated.View
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLiveRegion="polite"
      style={animatedStyle}
    >
      <View className={className}>{children}</View>
    </Animated.View>
  );
}

interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  testID?: string;
}

interface AnimatedSegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}

export function AnimatedSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
}: AnimatedSegmentedControlProps<T>) {
  const reducedMotion = Boolean(useReducedMotion());
  const [layouts, setLayouts] = useState<
    Record<string, { x: number; width: number }>
  >({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);
  const hasMeasuredRef = useRef(false);

  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});

  const handleOptionLayout = useCallback(
    (key: string) => (event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      const existing = layoutsRef.current[key];
      if (existing && existing.x === x && existing.width === width) {
        return;
      }
      layoutsRef.current = { ...layoutsRef.current, [key]: { x, width } };
      setLayouts(layoutsRef.current);
    },
    []
  );

  useEffect(() => {
    const target = layouts[value];
    if (!target) return;
    if (!hasMeasuredRef.current || reducedMotion) {
      hasMeasuredRef.current = true;
      indicatorX.set(target.x);
      indicatorW.set(target.width);
      return;
    }
    indicatorX.set(withTiming(target.x, TIMING_SEGMENT));
    indicatorW.set(withTiming(target.width, TIMING_SEGMENT));
    return () => {
      cancelAnimation(indicatorX);
      cancelAnimation(indicatorW);
    };
  }, [indicatorW, indicatorX, layouts, reducedMotion, value]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: indicatorW.get(),
  }));

  const activeLayout = layouts[value];

  return (
    <View
      accessibilityRole="tablist"
      className={`flex-row relative bg-slate-200/80 dark:bg-slate-900 p-1 rounded-[12px] ${className ?? ""}`}
    >
      {activeLayout ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: 4,
              bottom: 4,
              left: 0,
            },
            indicatorStyle,
          ]}
        >
          <View className="flex-1 rounded-[10px] bg-brand-600" />
        </Animated.View>
      ) : null}

      {options.map((opt) => {
        const isSelected = value === opt.key;
        const fallbackSelectedBg =
          !activeLayout && isSelected ? "bg-brand-600 rounded-[10px]" : "";
        return (
          <Pressable
            key={opt.key}
            testID={opt.testID}
            onLayout={handleOptionLayout(opt.key)}
            onPress={() => {
              if (opt.key !== value) {
                triggerPressableHaptic("selection");
                onChange(opt.key);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            hitSlop={4}
            pressRetentionOffset={12}
            className={`flex-1 min-h-[48px] justify-center items-center px-2 ${fallbackSelectedBg}`}
          >
            <Text
              className={`text-xs font-semibold ${
                isSelected
                  ? "text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface PressableRowProps extends Omit<PressableProps, "children" | "style"> {
  children: React.ReactNode;
  className?: string;
  containerClassName?: string;
  haptic?: PressableHaptic;
}

export function PressableRow({
  children,
  className,
  containerClassName,
  haptic = "none",
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: PressableRowProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={4}
      pressRetentionOffset={16}
      className={containerClassName}
      onPressIn={(event) => {
        if (!disabled) {
          triggerPressableHaptic(haptic);
          if (reducedMotion) {
            opacity.set(0.78);
          } else {
            opacity.set(withTiming(0.78, TIMING_PRESS));
          }
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (reducedMotion) {
          opacity.set(1);
        } else {
          opacity.set(withTiming(1, TIMING_PRESS));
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

export function AnimatedSkeletonBlock({
  className,
}: {
  className?: string;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const opacity = useSharedValue(reducedMotion ? 0.65 : 0.45);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(opacity);
      opacity.set(0.65);
      return;
    }
    opacity.set(0.45);
    opacity.set(withRepeat(withTiming(0.85, TIMING_SKELETON), -1, true));
    return () => {
      cancelAnimation(opacity);
    };
  }, [opacity, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <Animated.View style={animatedStyle}>
      <View
        className={`bg-slate-200/80 dark:bg-slate-800/80 rounded-[16px] ${className ?? ""}`}
      />
    </Animated.View>
  );
}

export function AnimatedContentFade({
  transitionKey,
  children,
}: {
  transitionKey: string | number;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const isFirstRender = useRef(true);
  const opacity = useSharedValue(1);
  const translateY = useSharedValue(0);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    opacity.set(0.6);
    opacity.set(withTiming(1, TIMING_MICRO));
    if (reducedMotion) {
      translateY.set(0);
    } else {
      translateY.set(4);
      translateY.set(withTiming(0, TIMING_MICRO));
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
  }, [opacity, reducedMotion, transitionKey, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

export function SpinningIcon({
  spinning,
  children,
}: {
  spinning: boolean;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (spinning && !reducedMotion) {
      rotation.set(0);
      rotation.set(withRepeat(withTiming(360, TIMING_SPIN), -1, false));
    } else {
      cancelAnimation(rotation);
      rotation.set(0);
    }
    return () => {
      cancelAnimation(rotation);
    };
  }, [reducedMotion, rotation, spinning]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

export function AnimatedProgressBar({
  progress,
  completed = false,
  trackClassName,
  testID,
}: {
  progress: number;
  completed?: boolean;
  trackClassName?: string;
  testID?: string;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const fill = useSharedValue(clamped);

  useEffect(() => {
    if (reducedMotion) {
      fill.set(clamped);
    } else {
      fill.set(withTiming(clamped, TIMING_PROGRESS));
    }
    return () => {
      cancelAnimation(fill);
    };
  }, [clamped, fill, reducedMotion]);

  const barStyle = useAnimatedStyle(() => ({
    width: "100%",
    transformOrigin: "left",
    transform: [{ scaleX: fill.get() }],
  }));

  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      className={`h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 ${trackClassName ?? ""}`}
    >
      <Animated.View
        style={barStyle}
        className={`h-full rounded-full ${
          completed ? "bg-emerald-600" : "bg-blue-600"
        }`}
      />
    </View>
  );
}

export function AnimatedCheckBounce({
  checked,
  children,
}: {
  checked: boolean;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const scale = useSharedValue(1);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    const wasChecked = prevCheckedRef.current;
    prevCheckedRef.current = checked;
    if (!wasChecked && checked && !reducedMotion) {
      scale.set(0.82);
      scale.set(withSpring(1, SPRING_CHECK));
    }
    return () => {
      cancelAnimation(scale);
    };
  }, [checked, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}
