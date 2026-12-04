import React, { useMemo, useRef, useState } from "react";
import { Switch, Text, TextInput, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
} from "react-native-reanimated";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Plus,
} from "lucide-react-native";
import { AnimatedContentFade } from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import { DURATION_MICRO } from "@/constants/motion";

interface DeadlinePickerCardProps {
  hasDeadline: boolean;
  onToggleDeadline: (enabled: boolean) => void;
  value: Date;
  onChange: (nextDate: Date) => void;
  isDark: boolean;
}

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

const DATE_PRESETS = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "+3 Days", days: 3 },
  { label: "+1 Week", days: 7 },
] as const;

const TIME_PRESETS = [
  { label: "8:00 AM", hour24: 8, minute: 0 },
  { label: "12:00 PM", hour24: 12, minute: 0 },
  { label: "5:00 PM", hour24: 17, minute: 0 },
  { label: "11:59 PM", hour24: 23, minute: 59 },
] as const;

const PANEL_ENTERING = FadeIn.duration(DURATION_MICRO).reduceMotion(
  ReduceMotion.System
);
const PANEL_EXITING = FadeOut.duration(DURATION_MICRO).reduceMotion(
  ReduceMotion.System
);

function getDefaultTomorrowNight(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(23, 59, 0, 0);
  return d;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isDaysFromToday(a: Date, daysFromToday: number): boolean {
  const target = new Date();
  target.setDate(target.getDate() + daysFromToday);
  return isSameCalendarDay(a, target);
}

function padTwo(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

interface TimeStepperProps {
  label: string;
  displayValue: string;
  displayTestID: string;
  decTestID: string;
  incTestID: string;
  decLabel: string;
  incLabel: string;
  isDark: boolean;
  onDec: () => void;
  onInc: () => void;
  onCommitValue: (raw: string) => void;
}

function TimeStepper({
  label,
  displayValue,
  displayTestID,
  decTestID,
  incTestID,
  decLabel,
  incLabel,
  isDark,
  onDec,
  onInc,
  onCommitValue,
}: TimeStepperProps) {
  const iconColor = isDark ? "#f8fafc" : "#090d16";
  const [draft, setDraft] = useState(displayValue);
  const [isFocused, setIsFocused] = useState(false);
  const draftRef = useRef(displayValue);
  const lastCommittedRef = useRef<string | null>(null);

  const commit = () => {
    setIsFocused(false);
    if (draftRef.current !== lastCommittedRef.current) {
      onCommitValue(draftRef.current);
    }
    lastCommittedRef.current = null;
  };

  return (
    <View className="flex-1 bg-white dark:bg-slate-900 rounded-[12px] p-1.5 items-center">
      <Text className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 mb-1">
        {label}
      </Text>
      <View className="flex-row items-center justify-between gap-1 w-full">
        <PressableScale
          testID={decTestID}
          haptic="selection"
          onPress={onDec}
          accessibilityLabel={decLabel}
          className="w-10 min-h-[48px] rounded-[8px] bg-slate-100 dark:bg-slate-800 items-center justify-center"
        >
          <Minus size={16} color={iconColor} />
        </PressableScale>
        <TextInput
          testID={displayTestID}
          value={isFocused ? draft : displayValue}
          onFocus={() => {
            draftRef.current = displayValue;
            lastCommittedRef.current = null;
            setDraft(displayValue);
            setIsFocused(true);
          }}
          onChangeText={(text) => {
            const digits = text.replace(/\D/g, "");
            draftRef.current = digits;
            setDraft(digits);
            if (digits.length === 2) {
              lastCommittedRef.current = digits;
              onCommitValue(digits);
            } else {
              lastCommittedRef.current = null;
            }
          }}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          accessibilityLabel={label}
          className="flex-1 min-w-[28px] min-h-[48px] text-center text-base font-mono font-bold text-[#090d16] dark:text-[#f8fafc]"
        />
        <PressableScale
          testID={incTestID}
          haptic="selection"
          onPress={onInc}
          accessibilityLabel={incLabel}
          className="w-10 min-h-[48px] rounded-[8px] bg-slate-100 dark:bg-slate-800 items-center justify-center"
        >
          <Plus size={16} color={iconColor} />
        </PressableScale>
      </View>
    </View>
  );
}

/**
 * Soft Minimalist Date & Time Picker card with inline calendar and time controls.
 */
export function DeadlinePickerCard({
  hasDeadline,
  onToggleDeadline,
  value,
  onChange,
  isDark,
}: DeadlinePickerCardProps) {
  const [activeMode, setActiveMode] = useState<"date" | "time" | null>(null);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(
    () => ({
      year: value.getFullYear(),
      month: value.getMonth(),
    })
  );

  const handleToggle = (enabled: boolean) => {
    setActiveMode(null);
    onToggleDeadline(enabled);
    if (enabled && Number.isNaN(value.getTime())) {
      onChange(getDefaultTomorrowNight());
    }
  };

  const openMode = (mode: "date" | "time") => {
    if (activeMode === mode) {
      setActiveMode(null);
      return;
    }
    if (mode === "date") {
      setViewMonth({ year: value.getFullYear(), month: value.getMonth() });
    }
    setActiveMode(mode);
  };

  const applyQuickPreset = (daysFromToday: number) => {
    const next = new Date();
    next.setDate(next.getDate() + daysFromToday);
    next.setHours(23, 59, 0, 0);
    onToggleDeadline(true);
    onChange(next);
    setViewMonth({ year: next.getFullYear(), month: next.getMonth() });
    setActiveMode(null);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewMonth.year, viewMonth.month + delta, 1);
    setViewMonth({ year: next.getFullYear(), month: next.getMonth() });
  };

  const selectCalendarDay = (day: number) => {
    const updated = new Date(value);
    updated.setFullYear(viewMonth.year, viewMonth.month, day);
    onChange(updated);
  };

  const setTime24 = (hour24: number, minute: number) => {
    const updated = new Date(value);
    updated.setHours(hour24, minute, 0, 0);
    onChange(updated);
  };

  const stepHour = (delta: number) => {
    const nextHour = (value.getHours() + delta + 24) % 24;
    setTime24(nextHour, value.getMinutes());
  };

  const stepMinute = (delta: number) => {
    const nextMin = (value.getMinutes() + delta + 60) % 60;
    setTime24(value.getHours(), nextMin);
  };

  const commitHour12 = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    const clamped12 = Math.min(12, Math.max(1, parsed));
    const currentlyPm = value.getHours() >= 12;
    const hour24 = (clamped12 % 12) + (currentlyPm ? 12 : 0);
    setTime24(hour24, value.getMinutes());
  };

  const commitMinute = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    setTime24(value.getHours(), Math.min(59, Math.max(0, parsed)));
  };

  const setPeriod = (isPm: boolean) => {
    const hour24 = value.getHours();
    const currentlyPm = hour24 >= 12;
    if (currentlyPm === isPm) return;
    setTime24((hour24 + 12) % 24, value.getMinutes());
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewMonth.year, viewMonth.month, 1).getDay();
    const daysInMonth = new Date(
      viewMonth.year,
      viewMonth.month + 1,
      0
    ).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(d);
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [viewMonth.month, viewMonth.year]);

  const monthLabel = useMemo(
    () =>
      new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString([], {
        month: "long",
        year: "numeric",
      }),
    [viewMonth.month, viewMonth.year]
  );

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

  const hours24 = value.getHours();
  const minutes = value.getMinutes();
  const isPm = hours24 >= 12;
  const displayHour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const today = new Date();

  return (
    <View
      testID="deadline-picker-card"
      className="bg-white dark:bg-slate-900 p-4 rounded-[16px] mb-5"
    >
      {/* Header & Toggle */}
      <View className="flex-row items-center justify-between mb-3">
        <View className="flex-row items-center">
          <Calendar size={18} color={isDark ? "#3b82f6" : "#2563eb"} />
          <Text className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc] ml-2">
            Due Date & Time
          </Text>
        </View>
        <Switch
          testID="deadline-toggle-switch"
          accessibilityLabel="Toggle due date and time"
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
            {DATE_PRESETS.map((preset) => {
              const isPresetActive = isDaysFromToday(value, preset.days);
              return (
                <PressableScale
                  key={preset.label}
                  testID={`deadline-preset-${preset.days}`}
                  haptic="selection"
                  onPress={() => applyQuickPreset(preset.days)}
                  className={`px-3 min-h-[48px] rounded-[8px] justify-center ${
                    isPresetActive
                      ? "bg-blue-600"
                      : "bg-slate-100 dark:bg-slate-800"
                  }`}
                >
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-semibold ${
                      isPresetActive
                        ? "text-white"
                        : "text-slate-700 dark:text-slate-200"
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
              testID="deadline-date-trigger"
              haptic="selection"
              onPress={() => openMode("date")}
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
                  <Text
                    testID="deadline-date-value"
                    className="text-sm font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5"
                  >
                    {formattedDate}
                  </Text>
                </View>
              </View>
              {activeMode === "date" ? (
                <ChevronDown size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
              ) : (
                <ChevronRight size={16} color={isDark ? "#94a3b8" : "#64748b"} />
              )}
            </PressableScale>

            <PressableScale
              testID="deadline-time-trigger"
              haptic="selection"
              onPress={() => openMode("time")}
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
                  <Text
                    testID="deadline-time-value"
                    className="text-sm font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5"
                  >
                    {formattedTime}
                  </Text>
                </View>
              </View>
              {activeMode === "time" ? (
                <ChevronDown size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
              ) : (
                <ChevronRight size={16} color={isDark ? "#94a3b8" : "#64748b"} />
              )}
            </PressableScale>
          </View>

          {/* Animated Soft Minimalist Inline Picker Panel */}
          {activeMode !== null && (
            <Animated.View
              entering={PANEL_ENTERING}
              exiting={PANEL_EXITING}
              className="mt-3 bg-slate-50 dark:bg-slate-800/70 rounded-[16px] p-3.5"
            >
              {activeMode === "date" ? (
                <View testID="deadline-calendar-panel">
                  <View className="flex-row items-center justify-between mb-3">
                    <PressableScale
                      testID="deadline-month-prev"
                      haptic="selection"
                      onPress={() => shiftMonth(-1)}
                      accessibilityLabel="Previous month"
                      className="min-w-[48px] min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 items-center justify-center"
                    >
                      <ChevronLeft
                        size={18}
                        color={isDark ? "#f8fafc" : "#090d16"}
                      />
                    </PressableScale>

                    <Text
                      testID="deadline-month-label"
                      className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc]"
                    >
                      {monthLabel}
                    </Text>

                    <PressableScale
                      testID="deadline-month-next"
                      haptic="selection"
                      onPress={() => shiftMonth(1)}
                      accessibilityLabel="Next month"
                      className="min-w-[48px] min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 items-center justify-center"
                    >
                      <ChevronRight
                        size={18}
                        color={isDark ? "#f8fafc" : "#090d16"}
                      />
                    </PressableScale>
                  </View>

                  <View className="flex-row mb-1">
                    {WEEKDAY_LABELS.map((wd) => (
                      <View key={wd} className="w-[14.28%] items-center py-1">
                        <Text className="text-[11px] font-bold uppercase text-slate-400 dark:text-slate-500">
                          {wd}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <AnimatedContentFade
                    transitionKey={`month-${viewMonth.year}-${viewMonth.month}`}
                  >
                    <View className="flex-row flex-wrap">
                      {calendarCells.map((day, idx) => {
                        if (day === null) {
                          return (
                            <View
                              key={`empty-${idx}`}
                              className="w-[14.28%] min-h-[48px]"
                            />
                          );
                        }
                        const cellDate = new Date(
                          viewMonth.year,
                          viewMonth.month,
                          day
                        );
                        const isSelected = isSameCalendarDay(cellDate, value);
                        const isToday = isSameCalendarDay(cellDate, today);

                        return (
                          <PressableScale
                            key={`day-${viewMonth.year}-${viewMonth.month}-${day}`}
                            testID={`deadline-day-${day}`}
                            haptic="selection"
                            onPress={() => selectCalendarDay(day)}
                            accessibilityLabel={`Select ${monthLabel} ${day}`}
                            containerClassName="w-[14.28%] p-1"
                            className="min-h-[48px] rounded-[8px] items-center justify-center overflow-hidden"
                          >
                            <View
                              style={{ borderRadius: 8 }}
                              className={`w-full min-h-[48px] rounded-[8px] items-center justify-center ${
                                isSelected
                                  ? "bg-blue-600"
                                  : isToday
                                    ? "bg-blue-100 dark:bg-blue-950/70"
                                    : "bg-transparent"
                              }`}
                            >
                              <Text
                                className={`text-xs font-mono font-semibold ${
                                  isSelected
                                    ? "text-white"
                                    : isToday
                                      ? "text-blue-600 dark:text-blue-400"
                                      : "text-[#090d16] dark:text-[#f8fafc]"
                                }`}
                              >
                                {day}
                              </Text>
                            </View>
                          </PressableScale>
                        );
                      })}
                    </View>
                  </AnimatedContentFade>
                </View>
              ) : (
                <View testID="deadline-time-panel">
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    Quick Time
                  </Text>
                  <View className="flex-row flex-wrap gap-2 mb-3.5">
                    {TIME_PRESETS.map((tp) => {
                      const isActive =
                        hours24 === tp.hour24 && minutes === tp.minute;
                      return (
                        <PressableScale
                          key={tp.label}
                          testID={`deadline-time-preset-${tp.hour24}-${tp.minute}`}
                          haptic="selection"
                          onPress={() => setTime24(tp.hour24, tp.minute)}
                          className={`px-3 min-h-[48px] rounded-[8px] justify-center ${
                            isActive
                              ? "bg-blue-600"
                              : "bg-white dark:bg-slate-900"
                          }`}
                        >
                          <Text
                            numberOfLines={1}
                            className={`text-xs font-mono font-semibold ${
                              isActive
                                ? "text-white"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {tp.label}
                          </Text>
                        </PressableScale>
                      );
                    })}
                  </View>

                  <View className="flex-row items-center gap-2">
                    <TimeStepper
                      label="Hour"
                      displayValue={padTwo(displayHour12)}
                      displayTestID="deadline-hour-display"
                      decTestID="deadline-hour-dec"
                      incTestID="deadline-hour-inc"
                      decLabel="Decrease hour"
                      incLabel="Increase hour"
                      isDark={isDark}
                      onDec={() => stepHour(-1)}
                      onInc={() => stepHour(1)}
                      onCommitValue={commitHour12}
                    />
                    <TimeStepper
                      label="Minute"
                      displayValue={padTwo(minutes)}
                      displayTestID="deadline-minute-display"
                      decTestID="deadline-minute-dec"
                      incTestID="deadline-minute-inc"
                      decLabel="Decrease minute"
                      incLabel="Increase minute"
                      isDark={isDark}
                      onDec={() => stepMinute(-1)}
                      onInc={() => stepMinute(1)}
                      onCommitValue={commitMinute}
                    />
                  </View>

                  {/* AM / PM Toggle */}
                  <View className="flex-row gap-2 mt-2.5">
                    {(
                      [
                        { label: "AM", pm: false, testID: "deadline-period-am" },
                        { label: "PM", pm: true, testID: "deadline-period-pm" },
                      ] as const
                    ).map((period) => {
                      const active = isPm === period.pm;
                      return (
                        <PressableScale
                          key={period.label}
                          testID={period.testID}
                          haptic="selection"
                          onPress={() => setPeriod(period.pm)}
                          containerClassName="flex-1"
                          className={`min-h-[48px] rounded-[12px] items-center justify-center ${
                            active
                              ? "bg-blue-600"
                              : "bg-white dark:bg-slate-900"
                          }`}
                        >
                          <Text
                            className={`text-xs font-mono font-bold ${
                              active
                                ? "text-white"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {period.label}
                          </Text>
                        </PressableScale>
                      );
                    })}
                  </View>
                </View>
              )}

              <PressableScale
                testID="deadline-picker-done"
                haptic="light"
                onPress={() => setActiveMode(null)}
                className="mt-3 min-h-[48px] py-3 rounded-[12px] bg-blue-600 items-center justify-center"
              >
                <Text className="text-white font-semibold text-sm">Done</Text>
              </PressableScale>
            </Animated.View>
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
