import React from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { DeadlinePickerCard } from "@/components/DeadlinePickerCard";
import { PressableScale } from "@/components/PressableScale";
import { PRIORITY_OPTIONS } from "@/constants/assignmentLabels";
import {
  assignmentFormSchema,
  type AssignmentFormValues,
} from "@/schemas/assignmentSchema";
import { apiClient } from "@/services/apiClient";
import { useThemeStore } from "@/stores/themeStore";

interface SubjectOption {
  id: number;
  name: string;
  color: string;
}

function getTitleError(err: unknown): string {
  if (
    typeof err === "object" &&
    err !== null &&
    "response" in err &&
    typeof (err as { response?: { data?: { title?: unknown[] } } }).response?.data
      ?.title?.[0] === "string"
  ) {
    return (err as { response: { data: { title: string[] } } }).response.data
      .title[0];
  }
  return "Could not save assignment.";
}

export default function NewAssignmentScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<AssignmentFormValues>({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: {
      title: "",
      instructions: "",
      subjectId: null,
      statusCode: "NOT_STARTED",
      priorityCode: "MEDIUM",
      hasDeadline: false,
      dueDate: (() => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(23, 59, 0, 0);
        return d;
      })(),
    },
  });

  const { data: subjects, isLoading: loadingSubjects } = useQuery<SubjectOption[]>({
    queryKey: ["subjects"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/subjects/");
      return res.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (payload: {
      title: string;
      instructions: string;
      subject_id: number | null;
      priority_code: string;
      status_code: string;
      due_at: string | null;
    }) => {
      const res = await apiClient.post("/assignments/", payload);
      return res.data;
    },
    onSuccess: (newAssignment) => {
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["assignments", "upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
      queryClient.invalidateQueries({ queryKey: ["notification-history"] });
      Alert.alert("Success", "Assignment created successfully!", [
        {
          text: "View Assignment",
          onPress: () => router.replace(`/assignment/${newAssignment.id}`),
        },
        {
          text: "Done",
          onPress: () => router.back(),
        },
      ]);
    },
    onError: (err: unknown) => {
      Alert.alert("Creation Failed", getTitleError(err));
    },
  });

  const onSubmit = (values: AssignmentFormValues) => {
    createMutation.mutate({
      title: values.title.trim(),
      instructions: values.instructions.trim(),
      subject_id: values.subjectId,
      priority_code: values.priorityCode,
      status_code: "NOT_STARTED",
      due_at: values.hasDeadline ? values.dueDate.toISOString() : null,
    });
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      <ScrollView
        className="flex-1 px-5 pt-3"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header bar */}
        <View className="flex-row items-center justify-between mb-6">
          <Text className="text-2xl font-bold text-[#090d16] dark:text-[#f8fafc]">
            New Assignment
          </Text>
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Close new assignment"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <X size={18} color={isDark ? "#f8fafc" : "#090d16"} />
          </PressableScale>
        </View>

        {/* Title Input */}
        <View className="mb-5">
          <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Assignment Title *
          </Text>
          <Controller
            control={control}
            name="title"
            render={({ field: { onChange, value } }) => (
              <TextInput
                value={value}
                onChangeText={onChange}
                placeholder="e.g. Chapter 4 Lab Exercise"
                placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
                className="rounded-[12px] min-h-[48px] px-4 py-3.5 text-base text-[#090d16] dark:text-[#f8fafc] bg-white dark:bg-slate-900"
              />
            )}
          />
          {errors.title?.message && (
            <Text className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1.5">
              {errors.title.message}
            </Text>
          )}
        </View>

        {/* Subject Picker */}
        <View className="mb-5">
          <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Subject / Class
          </Text>
          {loadingSubjects ? (
            <ActivityIndicator size="small" color="#2563eb" />
          ) : (
            <Controller
              control={control}
              name="subjectId"
              render={({ field: { onChange, value } }) => (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row">
                  <PressableScale
                    onPress={() => onChange(null)}
                    containerClassName="mr-2.5"
                    className={`px-4 min-h-[48px] rounded-[8px] justify-center ${
                      value === null
                        ? "bg-blue-600"
                        : "bg-white dark:bg-slate-900"
                    }`}
                  >
                    <Text
                      className={`text-sm font-medium ${
                        value === null
                          ? "text-white font-semibold"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      General / None
                    </Text>
                  </PressableScale>

                  {subjects?.map((sub) => {
                    const isSelected = value === sub.id;
                    return (
                      <PressableScale
                        key={sub.id}
                        onPress={() => onChange(sub.id)}
                        containerClassName="mr-2.5"
                        className={`px-4 min-h-[48px] rounded-[8px] flex-row items-center ${
                          isSelected
                            ? "bg-blue-600"
                            : "bg-white dark:bg-slate-900"
                        }`}
                      >
                        <View
                          className="w-2.5 h-2.5 rounded-full mr-2"
                          style={{ backgroundColor: sub.color || "#3b82f6" }}
                        />
                        <Text
                          className={`text-sm ${
                            isSelected
                              ? "text-white font-semibold"
                              : "text-slate-700 dark:text-slate-300 font-medium"
                          }`}
                        >
                          {sub.name}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </ScrollView>
              )}
            />
          )}
        </View>

        {/* Priority Selector */}
        <View className="mb-5">
          <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Priority Level
          </Text>
          <Controller
            control={control}
            name="priorityCode"
            render={({ field: { onChange, value } }) => (
              <View className="flex-row gap-2">
                {PRIORITY_OPTIONS.map((p) => {
                  const isSelected = value === p.code;
                  return (
                    <PressableScale
                      key={p.code}
                      onPress={() => onChange(p.code)}
                      containerClassName="flex-1"
                      className={`min-h-[48px] rounded-[8px] items-center justify-center ${
                        isSelected
                          ? "bg-blue-600"
                          : "bg-white dark:bg-slate-900"
                      }`}
                    >
                      <Text
                        className={`font-semibold text-sm ${
                          isSelected ? "text-white" : "text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {p.label}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            )}
          />
        </View>

        {/* Deadline Picker */}
        <Controller
          control={control}
          name="hasDeadline"
          render={({ field: { onChange: onToggleDeadline, value: hasDeadlineVal } }) => (
            <Controller
              control={control}
              name="dueDate"
              render={({ field: { onChange: onChangeDueDate, value: dueDateVal } }) => (
                <DeadlinePickerCard
                  hasDeadline={hasDeadlineVal}
                  onToggleDeadline={onToggleDeadline}
                  value={dueDateVal}
                  onChange={onChangeDueDate}
                  isDark={isDark}
                />
              )}
            />
          )}
        />

        {/* Instructions / Notes */}
        <View className="mb-8">
          <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Instructions & Notes
          </Text>
          <Controller
            control={control}
            name="instructions"
            render={({ field: { onChange, value } }) => (
              <TextInput
                value={value}
                onChangeText={onChange}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Add assignment requirements, rubrics, or reminders..."
                placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
                className="rounded-[12px] p-4 text-base text-[#090d16] dark:text-[#f8fafc] bg-white dark:bg-slate-900 min-h-[120px]"
              />
            )}
          />
        </View>

        {/* Submit Button */}
        <PressableScale
          onPress={() => handleSubmit(onSubmit)()}
          disabled={createMutation.isPending}
          className="w-full bg-blue-600 min-h-[48px] py-3.5 rounded-[12px] items-center justify-center mb-8"
        >
          {createMutation.isPending ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text className="text-white font-bold text-base">Create Assignment</Text>
          )}
        </PressableScale>
      </ScrollView>
    </SafeAreaView>
  );
}
