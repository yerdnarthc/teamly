import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import * as ExpoRouter from "expo-router";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { EASE_OUT, TIMING_STEP } from "@/constants/motion";

const TOTAL_STEPS = 3;

let lastObservedStep = 0;

export function resetStepIndicatorHistory() {
  lastObservedStep = 0;
}

const useStepFocus =
  typeof ExpoRouter.useFocusEffect === "function"
    ? ExpoRouter.useFocusEffect
    : function useFallbackEffect(cb: () => void) {
        useEffect(cb, [cb]);
      };

interface ForgotPasswordStepIndicatorProps {
  currentStep: 1 | 2 | 3;
}

export function ForgotPasswordStepIndicator({
  currentStep,
}: ForgotPasswordStepIndicatorProps) {
  const reducedMotion = useReducedMotion();
  const initialFrom =
    lastObservedStep > 0 ? lastObservedStep : Math.max(0, currentStep - 1);

  const seg1 = useSharedValue(1 <= initialFrom ? 1 : 0);
  const seg2 = useSharedValue(2 <= initialFrom ? 1 : 0);
  const seg3 = useSharedValue(3 <= initialFrom ? 1 : 0);
  const labelOpacity = useSharedValue(lastObservedStep === currentStep ? 1 : 0.65);
  const labelTranslateX = useSharedValue(0);

  const runTransition = useCallback(() => {
    const previous = lastObservedStep;
    const fromStep = previous > 0 ? previous : Math.max(0, currentStep - 1);
    const direction = previous === 0 ? 1 : currentStep >= previous ? 1 : -1;
    lastObservedStep = currentStep;

    const segments = [seg1, seg2, seg3];
    segments.forEach((sv, idx) => {
      const stepNum = idx + 1;
      const target = stepNum <= currentStep ? 1 : 0;
      if (reducedMotion) {
        sv.set(target);
      } else {
        sv.set(stepNum <= fromStep ? 1 : 0);
        sv.set(withTiming(target, TIMING_STEP));
      }
    });

    if (reducedMotion || previous === currentStep) {
      labelOpacity.set(1);
      labelTranslateX.set(0);
    } else {
      labelOpacity.set(0.65);
      labelOpacity.set(withTiming(1, { duration: 200, easing: EASE_OUT }));
      labelTranslateX.set(direction * 6);
      labelTranslateX.set(withTiming(0, { duration: 200, easing: EASE_OUT }));
    }
  }, [currentStep, labelOpacity, labelTranslateX, reducedMotion, seg1, seg2, seg3]);

  useStepFocus(runTransition);

  useEffect(() => {
    return () => {
      cancelAnimation(seg1);
      cancelAnimation(seg2);
      cancelAnimation(seg3);
      cancelAnimation(labelOpacity);
      cancelAnimation(labelTranslateX);
    };
  }, [labelOpacity, labelTranslateX, seg1, seg2, seg3]);

  const seg1Style = useAnimatedStyle(() => ({
    width: "100%",
    transformOrigin: "left",
    transform: [{ scaleX: seg1.get() }],
  }));
  const seg2Style = useAnimatedStyle(() => ({
    width: "100%",
    transformOrigin: "left",
    transform: [{ scaleX: seg2.get() }],
  }));
  const seg3Style = useAnimatedStyle(() => ({
    width: "100%",
    transformOrigin: "left",
    transform: [{ scaleX: seg3.get() }],
  }));
  const segmentStyles = [seg1Style, seg2Style, seg3Style];

  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelOpacity.get(),
    transform: [{ translateX: labelTranslateX.get() }],
  }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Account recovery progress, Step ${currentStep} of ${TOTAL_STEPS}`}
      accessibilityValue={{ min: 1, max: TOTAL_STEPS, now: currentStep }}
      className="mb-5"
    >
      <Animated.Text
        style={labelStyle}
        className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 dark:text-slate-300 mb-2"
      >
        {`Step ${currentStep} of ${TOTAL_STEPS}`}
      </Animated.Text>
      <View className="flex-row gap-2">
        {segmentStyles.map((fillStyle, idx) => (
          <View
            key={idx + 1}
            className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
          >
            <Animated.View
              className="bg-brand-600 dark:bg-brand-500 rounded-full"
              style={[{ position: "absolute", top: 0, bottom: 0, left: 0 }, fillStyle]}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
