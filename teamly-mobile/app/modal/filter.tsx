import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";
import { X, Check, RotateCcw } from "lucide-react-native";
import { PressableScale } from "../../src/components/PressableScale";
import { apiClient } from "../../src/services/apiClient";
import {
  AssignmentSortOption,
  useAssignmentFilterStore,
} from "../../src/stores/assignmentFilterStore";
import { useThemeStore } from "../../src/stores/themeStore";

interface SubjectOption {
  id: number;
  name: string;
  color: string;
}

const STATUS_OPTIONS = [
  { code: null, label: "All Statuses" },
  { code: "NOT_STARTED", label: "Not Started" },
  { code: "IN_PROGRESS", label: "In Progress" },
  { code: "COMPLETED", label: "Completed" },
];

const PRIORITY_OPTIONS = [
  { code: null, label: "All Priorities" },
  { code: "LOW", label: "Low" },
  { code: "MEDIUM", label: "Medium" },
  { code: "HIGH", label: "High" },
  { code: "URGENT", label: "Urgent" },
];

const SORT_OPTIONS: { code: AssignmentSortOption; label: string }[] = [
  { code: "due_asc", label: "Due Soonest" },
  { code: "due_desc", label: "Due Latest" },
  { code: "priority", label: "Priority" },
  { code: "subject", label: "Subject" },
  { code: "status", label: "Status" },
];

export default function FilterBottomSheetModal() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const { statusCode, priorityCode, subjectId, sortBy, setFilters } =
    useAssignmentFilterStore();

  const [draftStatus, setDraftStatus] = useState<string | null>(statusCode);
  const [draftPriority, setDraftPriority] = useState<string | null>(priorityCode);
  const [draftSubjectId, setDraftSubjectId] = useState<number | null>(subjectId);
  const [draftSortBy, setDraftSortBy] = useState<AssignmentSortOption>(sortBy);

  const { data: subjects, isLoading: loadingSubjects } = useQuery<SubjectOption[]>({
    queryKey: ["subjects"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/subjects/");
      return res.data;
    },
  });

  const handleReset = () => {
    setDraftStatus(null);
    setDraftPriority(null);
    setDraftSubjectId(null);
    setDraftSortBy("due_asc");
  };

  const handleApply = () => {
    setFilters({
      statusCode: draftStatus,
      priorityCode: draftPriority,
      subjectId: draftSubjectId,
      sortBy: draftSortBy,
    });
    router.back();
  };

  const activeDraftCount =
    (draftStatus ? 1 : 0) +
    (draftPriority ? 1 : 0) +
    (draftSubjectId ? 1 : 0) +
    (draftSortBy !== "due_asc" ? 1 : 0);

  return (
    <View className="flex-1 justify-end bg-black/50">
      {/* Backdrop tap to dismiss */}
      <Pressable className="flex-1" onPress={() => router.back()} />

      {/* Bottom Sheet Panel */}
      <View className="bg-white dark:bg-slate-900 rounded-t-[24px] max-h-[82%]">
        <SafeAreaView edges={["bottom", "left", "right"]} className="w-full max-h-full">
          {/* Drag Handle */}
          <View className="items-center pt-3 pb-1">
            <View className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700" />
          </View>

          {/* Header */}
          <View className="flex-row items-center justify-between px-5 py-3">
            <View className="flex-row items-center">
              <Text className="text-lg font-bold text-[#090d16] dark:text-[#f8fafc]">
                Filter Assignments
              </Text>
              {activeDraftCount > 0 && (
                <View className="ml-2 px-2 py-0.5 rounded-[8px] bg-blue-50 dark:bg-blue-950/70">
                  <Text className="text-xs font-mono font-bold text-blue-700 dark:text-blue-300">
                    {activeDraftCount}
                  </Text>
                </View>
              )}
            </View>

            <View className="flex-row items-center gap-2">
              <PressableScale
                onPress={handleReset}
                accessibilityLabel="Reset filters"
                className="flex-row items-center px-3.5 min-h-[48px] rounded-[12px] bg-slate-100 dark:bg-slate-800"
              >
                <RotateCcw size={14} color={isDark ? "#cbd5e1" : "#475569"} />
                <Text className="text-xs font-semibold text-slate-700 dark:text-slate-300 ml-1.5">
                  Reset
                </Text>
              </PressableScale>

              <PressableScale
                onPress={() => router.back()}
                accessibilityLabel="Close filter modal"
                className="w-12 h-12 min-h-[48px] rounded-[12px] bg-slate-100 dark:bg-slate-800 justify-center items-center"
              >
                <X size={18} color={isDark ? "#f8fafc" : "#090d16"} />
              </PressableScale>
            </View>
          </View>

          <ScrollView
            className="px-5 pt-2 flex-shrink"
            contentContainerStyle={{ paddingBottom: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Sort By Section */}
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Sort By
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-5">
              {SORT_OPTIONS.map((opt) => {
                const selected = draftSortBy === opt.code;
                return (
                  <PressableScale
                    key={opt.code}
                    testID={`filter-sort-${opt.code}`}
                    onPress={() => setDraftSortBy(opt.code)}
                    className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                      selected
                        ? "bg-blue-600"
                        : "bg-slate-100 dark:bg-slate-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        selected ? "text-white" : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>

            {/* Status Section */}
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Progress Status
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-5">
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = draftStatus === opt.code;
                return (
                  <PressableScale
                    key={opt.label}
                    onPress={() => setDraftStatus(opt.code)}
                    className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                      isSelected
                        ? "bg-blue-600"
                        : "bg-slate-100 dark:bg-slate-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        isSelected
                          ? "text-white"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>

            {/* Priority Section */}
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Priority Level
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-5">
              {PRIORITY_OPTIONS.map((opt) => {
                const isSelected = draftPriority === opt.code;
                return (
                  <PressableScale
                    key={opt.label}
                    testID={`filter-priority-${opt.code ?? "all"}`}
                    onPress={() => setDraftPriority(opt.code)}
                    className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                      isSelected
                        ? "bg-blue-600"
                        : "bg-slate-100 dark:bg-slate-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        isSelected
                          ? "text-white"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>

            {/* Subject Section */}
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Subject / Course
            </Text>
            {loadingSubjects ? (
              <ActivityIndicator size="small" color="#2563eb" className="my-3" />
            ) : (
              <View className="flex-row flex-wrap gap-2 mb-4">
                <PressableScale
                  onPress={() => setDraftSubjectId(null)}
                  className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                    draftSubjectId === null
                      ? "bg-blue-600"
                      : "bg-slate-100 dark:bg-slate-800"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      draftSubjectId === null
                        ? "text-white"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    All Courses
                  </Text>
                </PressableScale>

                {subjects?.map((sub) => {
                  const isSelected = draftSubjectId === sub.id;
                  return (
                    <PressableScale
                      key={sub.id}
                      testID={`filter-subject-${sub.id}`}
                      onPress={() => setDraftSubjectId(sub.id)}
                      className={`px-3.5 min-h-[48px] rounded-[8px] flex-row items-center ${
                        isSelected
                          ? "bg-blue-600"
                          : "bg-slate-100 dark:bg-slate-800"
                      }`}
                    >
                      <View
                        className="w-2.5 h-2.5 rounded-full mr-2"
                        style={{ backgroundColor: sub.color || "#3b82f6" }}
                      />
                      <Text
                        className={`text-xs font-semibold ${
                          isSelected
                            ? "text-white"
                            : "text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {sub.name}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            )}
          </ScrollView>

          {/* Apply CTA */}
          <View className="px-5 pt-3 pb-4">
            <PressableScale
              testID="filter-apply-button"
              onPress={handleApply}
              className="w-full bg-blue-600 min-h-[48px] py-3.5 rounded-[12px] flex-row items-center justify-center"
            >
              <Check size={18} color="#ffffff" />
              <Text className="text-white font-bold text-base ml-2">
                Apply Filters
              </Text>
            </PressableScale>
          </View>
        </SafeAreaView>
      </View>
    </View>
  );
}
