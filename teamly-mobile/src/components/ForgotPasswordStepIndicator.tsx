import React from "react";
import { View, Text } from "react-native";

const TOTAL_STEPS = 3;
const STEPS = [1, 2, 3] as const;

interface ForgotPasswordStepIndicatorProps {
  currentStep: 1 | 2 | 3;
}

export function ForgotPasswordStepIndicator({
  currentStep,
}: ForgotPasswordStepIndicatorProps) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: TOTAL_STEPS, now: currentStep }}
      className="mb-5"
    >
      <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 dark:text-slate-300 mb-2">
        {`Step ${currentStep} of ${TOTAL_STEPS}`}
      </Text>
      <View className="flex-row gap-2">
        {STEPS.map((step) => {
          const isCompletedOrActive = step <= currentStep;
          return (
            <View
              key={step}
              className={`flex-1 h-1.5 rounded-full ${
                isCompletedOrActive
                  ? "bg-brand-600 dark:bg-brand-500"
                  : "bg-slate-200 dark:bg-slate-800"
              }`}
            />
          );
        })}
      </View>
    </View>
  );
}
