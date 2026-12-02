import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Trash2,
  Check,
  AlertCircle,
  Info,
} from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { DeadlinePickerCard } from "@/components/DeadlinePickerCard";
import { PressableScale } from "@/components/PressableScale";
import {
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  type PriorityCode,
  type StatusCode,
} from "@/constants/assignmentLabels";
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

interface AssignmentDetail {
  id: number;
  title: string;
  instructions: string;
  due_at: string | null;
  source: string;
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: { id: number; name: string; color: string } | null;
}

function getDefaultDueDate(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(23, 59, 0, 0);
  return d;
}

function getUpdateErrorMessage(err: unknown): string {
  if (typeof err === "object" && err !== null && "response" in err) {
    const data = (
      err as {
        response?: {
          data?: {
            title?: string[];
            due_at?: string[];
            detail?: string;
          };
        };
      }
    ).response?.data;
    if (data?.title?.[0]) return data.title[0];
    if (data?.due_at?.[0]) return data.due_at[0];
    if (data?.detail) return data.detail;
  }
  return "Could not update assignment. Please try again.";
}

export default function EditAssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const initializedForIdRef = useRef<number | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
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
      dueDate: getDefaultDueDate(),
    },
  });

  const watchedTitle = useWatch({ control, name: "title" });
  const watchedInstructions = useWatch({ control, name: "instructions" });
  const watchedHasDeadline = useWatch({ control, name: "hasDeadline" });
  const watchedDueDate = useWatch({ control, name: "dueDate" });
  const formErrorMessage = errors.title?.message || errors.root?.message || null;

  const { data: assignment, isLoading: loadingAssignment } = useQuery<AssignmentDetail>({
    queryKey: ["assignment", id],
    queryFn: async () => {
      const res = await apiClient.get(`/assignments/${id}/`);
      return res.data;
    },
    enabled: !!id,
  });

  const { data: subjects, isLoading: loadingSubjects } = useQuery<SubjectOption[]>({
    queryKey: ["subjects"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/subjects/");
      return res.data;
    },
  });

  useEffect(() => {
    if (assignment && initializedForIdRef.current !== assignment.id) {
      initializedForIdRef.current = assignment.id;
      const rawStatus = assignment.status?.code as StatusCode;
      const nextStatus: StatusCode = STATUS_OPTIONS.some((s) => s.code === rawStatus)
        ? rawStatus
        : "NOT_STARTED";

      const rawPriority =
        assignment.priority?.code === "MED" ? "MEDIUM" : assignment.priority?.code;
      const nextPriority: PriorityCode = PRIORITY_OPTIONS.some(
        (p) => p.code === rawPriority
      )
        ? (rawPriority as PriorityCode)
        : "MEDIUM";

      let nextHasDeadline = false;
      let nextDueDate = getDefaultDueDate();
      if (assignment.due_at) {
        const parsed = new Date(assignment.due_at);
        if (!Number.isNaN(parsed.getTime())) {
          nextHasDeadline = true;
          nextDueDate = parsed;
        }
      }

      reset({
        title: assignment.title || "",
        instructions: assignment.instructions || "",
        subjectId: assignment.subject?.id ?? null,
        statusCode: nextStatus,
        priorityCode: nextPriority,
        hasDeadline: nextHasDeadline,
        dueDate: nextDueDate,
      });
    }
  }, [assignment, reset]);

  const invalidateAssignmentQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["assignment", id] });
    queryClient.invalidateQueries({ queryKey: ["assignments"] });
    queryClient.invalidateQueries({ queryKey: ["assignments", "upcoming"] });
    queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
    queryClient.invalidateQueries({ queryKey: ["subjects"] });
    queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
    queryClient.invalidateQueries({ queryKey: ["notification-history"] });
  };

  const updateMutation = useMutation({
    mutationFn: async (payload: {
      title?: string;
      instructions?: string;
      subject_id: number | null;
      status_code: StatusCode;
      priority_code: PriorityCode;
      due_at?: string | null;
    }) => {
      const res = await apiClient.patch(`/assignments/${id}/`, payload);
      return res.data;
    },
    onSuccess: () => {
      invalidateAssignmentQueries();
      router.back();
    },
    onError: (err: unknown) => {
      setError("root", { message: getUpdateErrorMessage(err) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/assignments/${id}/`);
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["assignment", id] });
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["assignments", "upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
      router.replace("/(tabs)");
    },
    onError: () => {
      Alert.alert("Delete Failed", "Could not delete this assignment. Please try again.");
    },
  });

  const onSubmit = (values: AssignmentFormValues) => {
    clearErrors("root");
    if (assignment?.source === "TEAMS") {
      updateMutation.mutate({
        subject_id: values.subjectId,
        status_code: values.statusCode,
        priority_code: values.priorityCode,
      });
      return;
    }

    updateMutation.mutate({
      title: values.title.trim(),
      instructions: values.instructions.trim(),
      subject_id: values.subjectId,
      status_code: values.statusCode,
      priority_code: values.priorityCode,
      due_at: values.hasDeadline ? values.dueDate.toISOString() : null,
    });
  };

  const confirmDelete = () => {
    Alert.alert(
      "Delete Assignment",
      `Are you sure you want to permanently delete "${assignment?.title || "this assignment"}" and all of its subtasks?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteMutation.mutate(),
        },
      ]
    );
  };

  if (loadingAssignment) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        className="flex-1 justify-center items-center bg-slate-100 dark:bg-[#090d16]"
      >
        <ActivityIndicator size="large" color="#2563eb" />
      </SafeAreaView>
    );
  }

  if (!assignment) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        className="flex-1 justify-center items-center bg-slate-100 dark:bg-[#090d16] p-6"
      >
        <Text className="text-slate-600 dark:text-slate-400 mb-4">
          Assignment not found.
        </Text>
        <PressableScale
          onPress={() => router.back()}
          className="bg-blue-600 px-6 min-h-[48px] rounded-[12px] justify-center items-center"
        >
          <Text className="text-white font-semibold">Go Back</Text>
        </PressableScale>
      </SafeAreaView>
    );
  }

  const isBusy = updateMutation.isPending || deleteMutation.isPending;
  const isTeamsSource = assignment.source === "TEAMS";

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          className="flex-1 px-5 pt-3"
          contentContainerStyle={{ paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header Bar */}
          <View className="flex-row items-center justify-between mb-6">
            <View className="flex-row items-center">
              <PressableScale
                onPress={() => router.back()}
                disabled={isBusy}
                accessibilityLabel="Back to assignment details"
                containerClassName="mr-3"
                className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
              >
                <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#090d16"} />
              </PressableScale>
              <Text className="text-xl font-bold text-[#090d16] dark:text-[#f8fafc]">
                Edit Assignment
              </Text>
            </View>

            <PressableScale
              onPress={confirmDelete}
              disabled={isBusy}
              accessibilityLabel="Delete assignment"
              className="w-12 h-12 min-h-[48px] rounded-[12px] bg-rose-50 dark:bg-rose-950/50 justify-center items-center"
            >
              <Trash2 size={18} color="#e11d48" />
            </PressableScale>
          </View>

          {/* Teams Source Notice */}
          {isTeamsSource && (
            <View className="flex-row items-start bg-blue-50 dark:bg-blue-950/50 p-4 rounded-[16px] mb-5">
              <Info size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
              <Text className="text-xs text-blue-800 dark:text-blue-200 ml-2.5 flex-1 leading-4">
                Synced from Microsoft Teams. External source fields are read-only, while your Teamly-managed status, priority, subject, and notes are preserved across future syncs.
              </Text>
            </View>
          )}

          {/* Inline Validation Banner */}
          {formErrorMessage && (
            <View className="flex-row items-center bg-rose-50 dark:bg-rose-950/60 p-4 rounded-[16px] mb-5">
              <AlertCircle size={18} color="#e11d48" />
              <Text className="text-xs font-medium text-rose-800 dark:text-rose-200 ml-2.5 flex-1">
                {formErrorMessage}
              </Text>
            </View>
          )}

          {/* Title Input */}
          <View className="mb-5">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Assignment Title *
              </Text>
              {isTeamsSource && (
                <View className="px-2 py-0.5 rounded-[8px] bg-blue-50 dark:bg-blue-950/60">
                  <Text className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Synced · Read-only
                  </Text>
                </View>
              )}
            </View>
            {isTeamsSource ? (
              <View className="rounded-[12px] px-4 py-3.5 bg-slate-200/70 dark:bg-slate-800/70">
                <Text className="text-base text-slate-700 dark:text-slate-300">
                  {watchedTitle}
                </Text>
              </View>
            ) : (
              <Controller
                control={control}
                name="title"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    testID="edit-title-input"
                    value={value}
                    onChangeText={(val) => {
                      onChange(val);
                      if (errors.root) clearErrors("root");
                    }}
                    placeholder="e.g. Chapter 4 Lab Exercise"
                    placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
                    className="rounded-[12px] min-h-[48px] px-4 py-3.5 text-base text-[#090d16] dark:text-[#f8fafc] bg-white dark:bg-slate-900"
                  />
                )}
              />
            )}
          </View>

          {/* Status Selector */}
          <View className="mb-5">
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Progress Status
            </Text>
            <Controller
              control={control}
              name="statusCode"
              render={({ field: { onChange, value } }) => (
                <View className="flex-row bg-white dark:bg-slate-900 p-1.5 rounded-[12px] gap-1.5">
                  {STATUS_OPTIONS.map((opt) => {
                    const isSelected = value === opt.code;
                    return (
                      <PressableScale
                        key={opt.code}
                        testID={`edit-status-${opt.code}`}
                        onPress={() => onChange(opt.code)}
                        containerClassName="flex-1"
                        className={`min-h-[48px] rounded-[8px] items-center justify-center ${
                          isSelected ? "bg-blue-600" : "bg-transparent"
                        }`}
                      >
                        <Text
                          className={`text-xs font-semibold ${
                            isSelected ? "text-white" : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {opt.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              )}
            />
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
                        testID={`edit-priority-${p.code}`}
                        onPress={() => onChange(p.code)}
                        containerClassName="flex-1"
                        className={`min-h-[48px] rounded-[8px] items-center justify-center ${
                          isSelected
                            ? "bg-blue-600"
                            : "bg-white dark:bg-slate-900"
                        }`}
                      >
                        <Text
                          className={`text-xs font-semibold ${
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
                      testID="edit-subject-none"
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
                          testID={`edit-subject-${sub.id}`}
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

          {/* Deadline Editor Card */}
          {isTeamsSource ? (
            <View className="mb-5 bg-slate-200/70 dark:bg-slate-800/70 rounded-[16px] p-4">
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Deadline
                </Text>
                <View className="px-2 py-0.5 rounded-[8px] bg-blue-50 dark:bg-blue-950/60">
                  <Text className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Synced · Read-only
                  </Text>
                </View>
              </View>
              <Text className="text-sm font-mono text-slate-700 dark:text-slate-300">
                {watchedHasDeadline && watchedDueDate
                  ? watchedDueDate.toLocaleString()
                  : "No deadline set"}
              </Text>
            </View>
          ) : (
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
          )}

          {/* Instructions / Notes */}
          <View className="mb-6">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Instructions & Notes
              </Text>
              {isTeamsSource && (
                <View className="px-2 py-0.5 rounded-[8px] bg-blue-50 dark:bg-blue-950/60">
                  <Text className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Synced · Read-only
                  </Text>
                </View>
              )}
            </View>
            {isTeamsSource ? (
              <View className="rounded-[12px] p-4 bg-slate-200/70 dark:bg-slate-800/70 min-h-[100px]">
                <Text className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {watchedInstructions || "No instructions provided."}
                </Text>
              </View>
            ) : (
              <Controller
                control={control}
                name="instructions"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    testID="edit-instructions-input"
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
            )}
          </View>

          {/* Primary Save Button */}
          <PressableScale
            testID="edit-save-button"
            onPress={() => handleSubmit(onSubmit)()}
            disabled={isBusy}
            className="w-full bg-blue-600 min-h-[48px] py-3.5 rounded-[12px] items-center flex-row justify-center mb-6"
          >
            {updateMutation.isPending ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Check size={18} color="#ffffff" />
                <Text className="text-white font-bold text-base ml-2">Save Changes</Text>
              </>
            )}
          </PressableScale>

          {/* Danger Zone: Delete Assignment */}
          <View className="bg-rose-50 dark:bg-rose-950/40 p-4 rounded-[16px]">
            <Text className="text-sm font-bold text-rose-800 dark:text-rose-200 mb-1">
              Danger Zone
            </Text>
            <Text className="text-xs text-rose-700/80 dark:text-rose-300/80 mb-3 leading-4">
              Deleting an assignment permanently removes its subtasks, notes, and AI summaries from your account.
            </Text>
            <PressableScale
              onPress={confirmDelete}
              disabled={isBusy}
              className="w-full bg-rose-600 min-h-[48px] py-3.5 rounded-[12px] items-center flex-row justify-center"
            >
              {deleteMutation.isPending ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <>
                  <Trash2 size={16} color="#ffffff" />
                  <Text className="text-white font-semibold text-sm ml-2">
                    Delete Assignment
                  </Text>
                </>
              )}
            </PressableScale>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
