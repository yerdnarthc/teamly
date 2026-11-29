import React, { useState } from "react";
import { View, Text, TextInput } from "react-native";

const OTP_LENGTH = 6;
const CELL_INDICES = [0, 1, 2, 3, 4, 5] as const;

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
  const activeIndex = Math.min(value.length, OTP_LENGTH - 1);

  return (
    <View className="mb-4">
      <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 dark:text-slate-300 mb-2">
        6-Digit Verification Code
      </Text>
      <View className="relative">
        <View className="flex-row gap-2">
          {CELL_INDICES.map((index) => {
            const digit = value[index] ?? "";
            const isActive = isFocused && index === activeIndex;
            const ringClass = error
              ? "border-[1.5px] border-rose-600 dark:border-rose-500"
              : isActive
                ? "border-[1.5px] border-brand-600 dark:border-brand-500"
                : "border-[1.5px] border-transparent";

            return (
              <View
                key={index}
                className={`flex-1 min-h-[56px] rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center ${ringClass}`}
              >
                <Text className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">
                  {digit}
                </Text>
              </View>
            );
          })}
        </View>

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
          editable={editable}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onSubmitEditing={onSubmitEditing}
          className="absolute inset-0 opacity-0"
        />
      </View>

      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1.5"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}
