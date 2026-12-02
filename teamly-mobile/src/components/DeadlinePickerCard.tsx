import React, { useState } from "react";
import { View, Text, Switch, Platform } from "react-native";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Calendar, Clock, ChevronRight } from "lucide-react-native";
import { PressableScale } from "./PressableScale";

interface DeadlinePickerCardProps {
  hasDeadline: boolean;
  onToggleDeadline: (enabled: boolean) => void;
  value: Date;
  onChange: (nextDate: Date) => void;
  isDark: boolean;
}

function getDefaultTomorrowNight(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(23, 59, 0, 0);
  return d;
}

function isSameCalendarDay(a: Date, daysFromToday: number): boolean {
  const target = new Date();
  target.setDate(target.getDate() + daysFromToday);
  return (
    a.getFullYear() === target.getFullYear() &&
    a.getMonth() === target.getMonth() &&
    a.getDate() === target.getDate()
  );
}

/**
 * Cross-platform Date & Time Picker card backed by native Android/iOS pickers.
 */
export function DeadlinePickerCard({
  hasDeadline,
  onToggleDeadline,
  value,
  onChange,
  isDark,
}: DeadlinePickerCardProps) {
  const [activeMode, setActiveMode] = useState<"date" | "time" | null>(null);

  const handleToggle = (enabled: boolean) => {
    setActiveMode(null);
    onToggleDeadline(enabled);
    if (enabled && Number.isNaN(value.getTime())) {
      onChange(getDefaultTomorrowNight());
    }
  };

  const applyQuickPreset = (daysFromToday: number) => {
    const next = new Date();
    next.setDate(next.getDate() + daysFromToday);
    next.setHours(23, 59, 0, 0);
    onToggleDeadline(true);
    onChange(next);
    setActiveMode(null);
  };

  const handlePickerChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === "android") {
      setActiveMode(null);
    }

    if (event.type === "dismissed" || !selected) {
      return;
    }

    const updated = new Date(value);
    if (activeMode === "date") {
      updated.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
    } else if (activeMode === "time") {
      updated.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
    }
    onChange(updated);
  };

  const formattedDate = value.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const formattedTime = value.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <View className="bg-white dark:bg-slate-900 p-4 rounded-[16px] mb-5">
      {/* Header & Toggle */}
      <View className="flex-row items-center justify-between mb-3">
        <View className="flex-row items-center">
          <Calendar size={18} color={isDark ? "#3b82f6" : "#2563eb"} />
          <Text className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc] ml-2">
            Due Date & Time
          </Text>
        </View>
        <Switch
          value={hasDeadline}
          onValueChange={handleToggle}
          trackColor={{ false: "#cbd5e1", true: "#2563eb" }}
          thumbColor="#ffffff"
        />
      </View>

      {hasDeadline ? (
        <>
          {/* Quick Date Presets */}
          <View className="flex-row flex-wrap gap-2 mb-3.5">
            {[
              { label: "Today", days: 0 },
              { label: "Tomorrow", days: 1 },
              { label: "+3 Days", days: 3 },
              { label: "+1 Week", days: 7 },
            ].map((preset) => {
              const isPresetActive = isSameCalendarDay(value, preset.days);
              return (
                <PressableScale
                  key={preset.label}
                  onPress={() => applyQuickPreset(preset.days)}
                  className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                    isPresetActive
                      ? "bg-blue-600"
                      : "bg-slate-100 dark:bg-slate-800"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      isPresetActive ? "text-white" : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {preset.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          {/* Interactive Date & Time Tap Buttons */}
          <View className="gap-2.5">
            <PressableScale
              onPress={() => setActiveMode(activeMode === "date" ? null : "date")}
              accessibilityLabel="Select due date"
              className={`flex-row items-center justify-between px-3.5 py-3 min-h-[48px] rounded-[12px] ${
                activeMode === "date"
                  ? "bg-blue-50 dark:bg-blue-950/60"
                  : "bg-slate-100 dark:bg-slate-800"
              }`}
            >
              <View className="flex-row items-center">
                <View className="w-9 h-9 rounded-[8px] bg-blue-100 dark:bg-blue-950/70 justify-center items-center mr-3">
                  <Calendar size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
                </View>
                <View>
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Due Date
                  </Text>
                  <Text className="text-sm font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5">
                    {formattedDate}
                  </Text>
                </View>
              </View>
              <ChevronRight size={16} color={isDark ? "#94a3b8" : "#64748b"} />
            </PressableScale>

            <PressableScale
              onPress={() => setActiveMode(activeMode === "time" ? null : "time")}
              accessibilityLabel="Select due time"
              className={`flex-row items-center justify-between px-3.5 py-3 min-h-[48px] rounded-[12px] ${
                activeMode === "time"
                  ? "bg-blue-50 dark:bg-blue-950/60"
                  : "bg-slate-100 dark:bg-slate-800"
              }`}
            >
              <View className="flex-row items-center">
                <View className="w-9 h-9 rounded-[8px] bg-indigo-100 dark:bg-indigo-950/70 justify-center items-center mr-3">
                  <Clock size={16} color={isDark ? "#818cf8" : "#4f46e5"} />
                </View>
                <View>
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Due Time
                  </Text>
                  <Text className="text-sm font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5">
                    {formattedTime}
                  </Text>
                </View>
              </View>
              <ChevronRight size={16} color={isDark ? "#94a3b8" : "#64748b"} />
            </PressableScale>
          </View>

          {/* Native Platform Picker */}
          {activeMode !== null && (
            <View className="mt-3 pt-3">
              <DateTimePicker
                value={value}
                mode={activeMode}
                display={
                  Platform.OS === "ios"
                    ? activeMode === "date"
                      ? "inline"
                      : "spinner"
                    : "default"
                }
                is24Hour={false}
                themeVariant={isDark ? "dark" : "light"}
                accentColor="#2563eb"
                onChange={handlePickerChange}
              />

              {Platform.OS === "ios" && (
                <PressableScale
                  onPress={() => setActiveMode(null)}
                  className="mt-2 min-h-[48px] py-3 rounded-[12px] bg-blue-600 items-center justify-center"
                >
                  <Text className="text-white font-semibold text-xs">Done</Text>
                </PressableScale>
              )}
            </View>
          )}
        </>
      ) : (
        <Text className="text-xs text-slate-500 dark:text-slate-400">
          No deadline set. Toggle on to pick a due date and time.
        </Text>
      )}
    </View>
  );
}
