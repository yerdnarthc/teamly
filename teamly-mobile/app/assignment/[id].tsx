import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
  LayoutAnimation,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useReducedMotion } from "react-native-reanimated";
import {
  Sparkles,
  CheckCircle2,
  Circle,
  Calendar,
  Plus,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  ExternalLink,
  Check,
  X,
  MoreHorizontal,
  FileText,
} from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import {
  AnimatedCheckBounce,
  AnimatedContentFade,
  AnimatedProgressBar,
  AnimatedSegmentedControl,
} from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import { apiClient } from "@/services/apiClient";
import { useThemeStore } from "@/stores/themeStore";

interface Subtask {
  id: number;
  title: string;
  is_done: boolean;
  sort_order: number;
}

interface AiSummary {
  summary: string;
  requirements: string[];
  deadlines: string[];
  suggested_subtasks: string[];
  model: string;
}

interface AssignmentDetail {
  id: number;
  title: string;
  instructions: string;
  due_at: string | null;
  source: string;
  teams_url: string;
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: { id: number; name: string; color: string } | null;
  subtasks: Subtask[];
  ai_summary: AiSummary | null;
}

type DetailTab = "checklist" | "brief" | "ai";

const PRIORITY_BADGE: Record<string, { label: string; bg: string; text: string }> = {
  URGENT: {
    label: "Urgent",
    bg: "bg-rose-50 dark:bg-rose-950/60",
    text: "text-rose-700 dark:text-rose-300",
  },
  HIGH: {
    label: "High",
    bg: "bg-rose-50 dark:bg-rose-950/50",
    text: "text-rose-700 dark:text-rose-300",
  },
  MEDIUM: {
    label: "Medium",
    bg: "bg-amber-50 dark:bg-amber-950/50",
    text: "text-amber-700 dark:text-amber-300",
  },
  MED: {
    label: "Medium",
    bg: "bg-amber-50 dark:bg-amber-950/50",
    text: "text-amber-700 dark:text-amber-300",
  },
  LOW: {
    label: "Low",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
  },
};

export default function AssignmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";
  const reducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<DetailTab>("checklist");
  const [nowMs] = useState(() => Date.now());
  const [expandedSubtaskId, setExpandedSubtaskId] = useState<number | null>(null);
  const [adoptingTitle, setAdoptingTitle] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [editingSubtaskId, setEditingSubtaskId] = useState<number | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState("");

  const { data: assignment, isLoading } = useQuery<AssignmentDetail>({
    queryKey: ["assignment", id],
    queryFn: async () => {
      const res = await apiClient.get(`/assignments/${id}/`);
      return res.data;
    },
  });

  const animateChecklistChange = () => {
    if (!reducedMotion && typeof LayoutAnimation?.configureNext === "function") {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
  };

  const invalidateFeedLists = () => {
    queryClient.invalidateQueries({ queryKey: ["assignments"] });
  };

  // Mutation: Toggle subtask completion (optimistic frame-0 + haptic feedback)
  const toggleSubtaskMutation = useMutation({
    mutationFn: async (subtask: Subtask) => {
      const res = await apiClient.post<Subtask>(
        `/assignments/subtasks/${subtask.id}/toggle/`
      );
      return res.data;
    },
    onMutate: async (subtask) => {
      if (!subtask.is_done) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      } else {
        Haptics.selectionAsync().catch(() => {});
      }
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: previous.subtasks.map((st) =>
            st.id === subtask.id ? { ...st, is_done: !st.is_done } : st
          ),
        });
      }
      return { previous };
    },
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], (current) =>
          current
            ? {
                ...current,
                subtasks: current.subtasks.map((st) =>
                  st.id === updated.id ? updated : st
                ),
              }
            : current
        );
      }
      invalidateFeedLists();
    },
    onError: (_err, _subtask, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      Alert.alert("Error", "Could not toggle subtask status.");
    },
  });

  // Mutation: Create manual subtask (optimistic frame-0 + in-place reconciliation)
  const createSubtaskMutation = useMutation({
    mutationFn: async ({ title }: { title: string; tempId: number }) => {
      const res = await apiClient.post<Subtask>(`/assignments/${id}/subtasks/`, {
        title,
      });
      return res.data;
    },
    onMutate: async ({ title, tempId }) => {
      Haptics.selectionAsync().catch(() => {});
      animateChecklistChange();
      setNewSubtaskTitle("");
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        const nextSortOrder =
          previous.subtasks.length > 0
            ? Math.max(...previous.subtasks.map((s) => s.sort_order)) + 1
            : 0;
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: [
            ...previous.subtasks,
            {
              id: tempId,
              title,
              is_done: false,
              sort_order: nextSortOrder,
            },
          ],
        });
      }
      return { previous, tempId, title };
    },
    onSuccess: (created, _vars, context) => {
      if (created?.id && context) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], (current) =>
          current
            ? {
                ...current,
                subtasks: current.subtasks.map((st) =>
                  st.id === context.tempId ? created : st
                ),
              }
            : current
        );
      }
      invalidateFeedLists();
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      if (context?.title) {
        setNewSubtaskTitle(context.title);
      }
      Alert.alert("Error", "Could not add subtask.");
    },
  });

  // Mutation: Rename subtask (optimistic frame-0 + in-place reconciliation)
  const updateSubtaskMutation = useMutation({
    mutationFn: async ({
      subtaskId,
      title,
    }: {
      subtaskId: number;
      title: string;
    }) => {
      const res = await apiClient.patch<Subtask>(
        `/assignments/subtasks/${subtaskId}/`,
        { title }
      );
      return res.data;
    },
    onMutate: async ({ subtaskId, title }) => {
      setEditingSubtaskId(null);
      setEditingSubtaskTitle("");
      setExpandedSubtaskId(null);
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: previous.subtasks.map((st) =>
            st.id === subtaskId ? { ...st, title } : st
          ),
        });
      }
      return { previous };
    },
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], (current) =>
          current
            ? {
                ...current,
                subtasks: current.subtasks.map((st) =>
                  st.id === updated.id ? updated : st
                ),
              }
            : current
        );
      }
      invalidateFeedLists();
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      Alert.alert("Error", "Could not update subtask.");
    },
  });

  // Mutation: Atomic bulk reorder (optimistic frame-0 + single POST)
  const reorderSubtaskMutation = useMutation({
    mutationFn: async ({ orderedIds }: { orderedIds: number[] }) => {
      const res = await apiClient.post<Subtask[]>(
        `/assignments/${id}/subtasks/reorder/`,
        { subtask_ids: orderedIds }
      );
      return res.data;
    },
    onMutate: async ({ orderedIds }) => {
      Haptics.selectionAsync().catch(() => {});
      animateChecklistChange();
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        const byId = new Map(previous.subtasks.map((st) => [st.id, st]));
        const reordered = orderedIds
          .map((sid, idx) => {
            const st = byId.get(sid);
            return st ? { ...st, sort_order: idx } : null;
          })
          .filter((st): st is Subtask => st !== null);
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: reordered,
        });
      }
      return { previous };
    },
    onSuccess: (ordered) => {
      if (Array.isArray(ordered) && ordered.length > 0) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], (current) =>
          current ? { ...current, subtasks: ordered } : current
        );
      }
      invalidateFeedLists();
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      Alert.alert("Error", "Could not reorder subtasks.");
    },
  });

  // Mutation: Delete subtask (optimistic frame-0)
  const deleteSubtaskMutation = useMutation({
    mutationFn: async (subtaskId: number) => {
      await apiClient.delete(`/assignments/subtasks/${subtaskId}/`);
    },
    onMutate: async (subtaskId) => {
      Haptics.selectionAsync().catch(() => {});
      animateChecklistChange();
      setExpandedSubtaskId(null);
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: previous.subtasks.filter((st) => st.id !== subtaskId),
        });
      }
      return { previous };
    },
    onSuccess: () => {
      invalidateFeedLists();
    },
    onError: (_err, _subtaskId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      Alert.alert("Error", "Could not delete subtask.");
    },
  });

  // Mutation: Adopt suggested AI subtask (optimistic frame-0 + in-place reconciliation)
  const adoptSubtaskMutation = useMutation({
    mutationFn: async ({ title }: { title: string; tempId: number }) => {
      const res = await apiClient.post<Subtask>(
        `/assignments/${id}/adopt-subtask/`,
        { title }
      );
      return res.data;
    },
    onMutate: async ({ title, tempId }) => {
      Haptics.selectionAsync().catch(() => {});
      animateChecklistChange();
      setAdoptingTitle(title);
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], {
          ...previous,
          subtasks: [
            ...previous.subtasks,
            {
              id: tempId,
              title,
              is_done: false,
              sort_order: previous.subtasks.length,
            },
          ],
        });
      }
      return { previous, tempId };
    },
    onSuccess: (created, _vars, context) => {
      if (created?.id && context) {
        queryClient.setQueryData<AssignmentDetail>(["assignment", id], (current) =>
          current
            ? {
                ...current,
                subtasks: current.subtasks.map((st) =>
                  st.id === context.tempId ? created : st
                ),
              }
            : current
        );
      }
      invalidateFeedLists();
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      Alert.alert("Error", "Could not adopt suggested subtask.");
    },
    onSettled: () => {
      setAdoptingTitle(null);
    },
  });

  // Mutation: Delete assignment
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/assignments/${id}/`);
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["assignment", id] });
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["assignments", "upcoming"] });
      queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
      router.back();
    },
    onError: () => {
      Alert.alert("Delete Failed", "Could not delete this assignment.");
    },
  });

  const handleConfirmDelete = () => {
    Alert.alert(
      "Delete Assignment",
      `Permanently remove "${assignment?.title || "this assignment"}" and all subtasks?`,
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

  const generateAiMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/assistant/analyze/${id}/`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["assignment", id] });
      queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
    },
    onError: () => {
      Alert.alert("Analysis Failed", "Could not generate AI breakdown right now.");
    },
  });

  const handleAddSubtask = () => {
    const cleaned = newSubtaskTitle.trim();
    if (!cleaned) return;
    createSubtaskMutation.mutate({ title: cleaned, tempId: -Date.now() });
  };

  const handleSaveSubtaskEdit = (subtaskId: number) => {
    const cleaned = editingSubtaskTitle.trim();
    if (!cleaned || subtaskId < 0) return;
    updateSubtaskMutation.mutate({ subtaskId, title: cleaned });
  };

  const handleMoveSubtask = (index: number, direction: -1 | 1) => {
    if (!assignment) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= assignment.subtasks.length) return;
    if (assignment.subtasks.some((st) => st.id < 0)) return;
    const ids = assignment.subtasks.map((st) => st.id);
    const tmp = ids[index];
    ids[index] = ids[targetIndex];
    ids[targetIndex] = tmp;
    reorderSubtaskMutation.mutate({ orderedIds: ids });
  };

  const handleToggleActionsTray = (subtaskId: number) => {
    animateChecklistChange();
    setExpandedSubtaskId((prev) => (prev === subtaskId ? null : subtaskId));
  };

  if (isLoading) {
    return (
      <View className="flex-1 justify-center items-center bg-slate-100 dark:bg-[#090d16]">
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (!assignment) {
    return (
      <View className="flex-1 justify-center items-center bg-slate-100 dark:bg-[#090d16] p-6">
        <Text className="text-slate-600 dark:text-slate-400">
          Assignment not found.
        </Text>
      </View>
    );
  }

  const existingSubtaskTitles = new Set(
    assignment.subtasks.map((s) => s.title.toLowerCase().trim())
  );
  const completedCount = assignment.subtasks.filter((s) => s.is_done).length;
  const totalCount = assignment.subtasks.length;
  const progressRatio = totalCount > 0 ? completedCount / totalCount : 0;
  const isAllDone = totalCount > 0 && completedCount === totalCount;
  const isOverdue =
    Boolean(assignment.due_at) &&
    assignment.status.code !== "COMPLETED" &&
    new Date(assignment.due_at as string).getTime() < nowMs;
  const pBadge = PRIORITY_BADGE[assignment.priority?.code] || PRIORITY_BADGE.MEDIUM;

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      <ScrollView
        className="flex-1 px-5 pt-3"
        contentContainerStyle={{ paddingBottom: 60 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Action Bar */}
        <View className="flex-row items-center justify-between mb-4">
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#090d16"} />
          </PressableScale>

          <View className="flex-row items-center gap-2.5">
            <PressableScale
              onPress={() => router.push(`/assignment/${assignment.id}/edit`)}
              disabled={deleteMutation.isPending}
              accessibilityLabel="Edit assignment"
              className="flex-row items-center px-4 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900"
            >
              <Pencil size={15} color={isDark ? "#f8fafc" : "#090d16"} />
              <Text className="text-xs font-semibold text-[#090d16] dark:text-[#f8fafc] ml-1.5">
                Edit
              </Text>
            </PressableScale>

            <PressableScale
              onPress={handleConfirmDelete}
              disabled={deleteMutation.isPending}
              accessibilityLabel="Delete assignment"
              className="w-12 h-12 min-h-[48px] rounded-[12px] bg-rose-50 dark:bg-rose-950/50 justify-center items-center"
            >
              {deleteMutation.isPending ? (
                <ActivityIndicator size="small" color="#e11d48" />
              ) : (
                <Trash2 size={16} color="#e11d48" />
              )}
            </PressableScale>
          </View>
        </View>

        {/* Hero Study Summary Card (Brilliant / Uxcel pattern) */}
        <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 mr-2">
              {assignment.subject ? (
                <View
                  className="px-3 py-1 rounded-[8px] self-start max-w-full"
                  style={{ backgroundColor: `${assignment.subject.color}18` }}
                >
                  <Text
                    className="text-xs font-bold"
                    style={{ color: assignment.subject.color }}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {assignment.subject.name}
                  </Text>
                </View>
              ) : (
                <View className="bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-[8px] self-start">
                  <Text className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    General
                  </Text>
                </View>
              )}
            </View>

            <View className="flex-row items-center gap-1.5 flex-shrink-0">
              <View className={`px-2.5 py-1 rounded-[8px] ${pBadge.bg}`}>
                <Text className={`text-xs font-semibold ${pBadge.text}`}>
                  {pBadge.label}
                </Text>
              </View>
              <View className="bg-blue-50 dark:bg-blue-950/60 px-3 py-1 rounded-[8px]">
                <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                  {assignment.status.label}
                </Text>
              </View>
            </View>
          </View>

          <Text className="text-2xl font-bold text-[#090d16] dark:text-[#f8fafc] mb-3">
            {assignment.title}
          </Text>

          <View className="flex-row items-center justify-between flex-wrap gap-2 mb-4">
            <View
              className={`flex-row items-center px-3 py-1.5 rounded-[8px] ${
                isOverdue
                  ? "bg-rose-50 dark:bg-rose-950/50"
                  : "bg-slate-100 dark:bg-slate-800"
              }`}
            >
              <Calendar
                size={14}
                color={isOverdue ? "#e11d48" : isDark ? "#94a3b8" : "#64748b"}
              />
              <Text
                className={`text-xs font-mono ml-2 ${
                  isOverdue
                    ? "text-rose-700 dark:text-rose-300 font-semibold"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {assignment.due_at
                  ? new Date(assignment.due_at).toLocaleString()
                  : "No deadline"}
              </Text>
            </View>

            {assignment.teams_url ? (
              <PressableScale
                onPress={() => Linking.openURL(assignment.teams_url).catch(() => {})}
                className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3.5 min-h-[48px] rounded-[12px]"
              >
                <ExternalLink size={14} color={isDark ? "#93c5fd" : "#2563eb"} />
                <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 ml-1.5">
                  Open in Teams
                </Text>
              </PressableScale>
            ) : null}
          </View>

          {/* Live Study Progress Meter */}
          <View className="bg-slate-100 dark:bg-slate-800/80 rounded-[12px] p-3.5">
            <View className="flex-row items-center justify-between mb-2">
              <Text
                className={`text-xs font-bold uppercase tracking-wider ${
                  isAllDone
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {isAllDone ? "All steps complete" : "Study Progress"}
              </Text>
              <Text
                testID="subtask-ratio-badge"
                className="text-xs font-mono font-bold text-[#090d16] dark:text-[#f8fafc]"
              >
                {completedCount}/{totalCount}
              </Text>
            </View>
            <AnimatedProgressBar
              testID="study-progress-bar"
              progress={progressRatio}
              completed={isAllDone}
            />
          </View>
        </View>

        {/* Animated Segmented Workspace Tabs (Uxcel / Mimo pattern) */}
        <AnimatedSegmentedControl<DetailTab>
          value={activeTab}
          onChange={setActiveTab}
          className="mb-4"
          options={[
            { key: "checklist", label: "Checklist", testID: "detail-tab-checklist" },
            { key: "brief", label: "Brief", testID: "detail-tab-brief" },
            { key: "ai", label: "AI Tutor", testID: "detail-tab-ai" },
          ]}
        />

        {/* Active Tab Workspace */}
        <AnimatedContentFade transitionKey={activeTab}>
          {activeTab === "checklist" && (
            <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
              {/* Inline Manual Subtask Creation */}
              <View className="flex-row items-center gap-2 mb-3.5">
                <TextInput
                  testID="add-subtask-input"
                  value={newSubtaskTitle}
                  onChangeText={setNewSubtaskTitle}
                  placeholder="Add a study step..."
                  placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
                  returnKeyType="done"
                  blurOnSubmit={false}
                  onSubmitEditing={handleAddSubtask}
                  className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3.5 py-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
                />
                <PressableScale
                  testID="add-subtask-button"
                  onPress={handleAddSubtask}
                  disabled={!newSubtaskTitle.trim()}
                  accessibilityLabel="Add subtask"
                  className="w-12 h-12 min-h-[48px] rounded-[12px] bg-blue-600 justify-center items-center"
                >
                  <Plus size={18} color="#ffffff" />
                </PressableScale>
              </View>

              {assignment.subtasks.length > 0 ? (
                <View className="gap-2">
                  {assignment.subtasks.map((subtask, index) => {
                    const isEditing = editingSubtaskId === subtask.id;
                    const isSyncingTemp = subtask.id < 0;
                    const isExpanded = expandedSubtaskId === subtask.id;
                    return (
                      <View
                        key={subtask.id}
                        className="bg-slate-100 dark:bg-slate-800 rounded-[12px] px-3 py-2"
                      >
                        {isEditing ? (
                          <View className="flex-row items-center gap-2">
                            <TextInput
                              testID={`subtask-edit-input-${subtask.id}`}
                              value={editingSubtaskTitle}
                              onChangeText={setEditingSubtaskTitle}
                              autoFocus
                              returnKeyType="done"
                              onSubmitEditing={() => handleSaveSubtaskEdit(subtask.id)}
                              className="flex-1 bg-white dark:bg-slate-900 rounded-[8px] min-h-[48px] px-3 text-sm text-[#090d16] dark:text-[#f8fafc]"
                            />
                            <PressableScale
                              testID={`subtask-save-${subtask.id}`}
                              onPress={() => handleSaveSubtaskEdit(subtask.id)}
                              accessibilityLabel="Save subtask title"
                              className="w-12 h-12 min-h-[48px] rounded-[8px] bg-blue-600 justify-center items-center"
                            >
                              <Check size={16} color="#ffffff" />
                            </PressableScale>
                            <PressableScale
                              onPress={() => {
                                setEditingSubtaskId(null);
                                setEditingSubtaskTitle("");
                              }}
                              accessibilityLabel="Cancel editing subtask"
                              className="w-12 h-12 min-h-[48px] rounded-[8px] bg-white dark:bg-slate-900 justify-center items-center"
                            >
                              <X size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                            </PressableScale>
                          </View>
                        ) : (
                          <View>
                            <View className="flex-row items-center">
                              <PressableScale
                                testID={`subtask-toggle-${subtask.id}`}
                                disabled={isSyncingTemp}
                                onPress={() => toggleSubtaskMutation.mutate(subtask)}
                                containerClassName="flex-1"
                                className="flex-row items-center min-h-[48px] py-1 pr-2"
                              >
                                <AnimatedCheckBounce checked={subtask.is_done}>
                                  {subtask.is_done ? (
                                    <CheckCircle2 size={20} color="#16a34a" />
                                  ) : (
                                    <Circle
                                      size={20}
                                      color={isDark ? "#94a3b8" : "#64748b"}
                                    />
                                  )}
                                </AnimatedCheckBounce>
                                <Text
                                  className={`ml-3 text-sm flex-1 ${
                                    subtask.is_done
                                      ? "line-through text-slate-400 dark:text-slate-500"
                                      : "text-[#090d16] dark:text-[#f8fafc]"
                                  }`}
                                >
                                  {subtask.title}
                                </Text>
                              </PressableScale>

                              {!isSyncingTemp && (
                                <PressableScale
                                  testID={`subtask-actions-${subtask.id}`}
                                  onPress={() => handleToggleActionsTray(subtask.id)}
                                  accessibilityLabel="Toggle subtask actions"
                                  className={`w-12 h-12 min-h-[48px] rounded-[8px] justify-center items-center ${
                                    isExpanded
                                      ? "bg-blue-50 dark:bg-blue-950/60"
                                      : "bg-white dark:bg-slate-900"
                                  }`}
                                >
                                  <MoreHorizontal
                                    size={16}
                                    color={
                                      isExpanded
                                        ? "#2563eb"
                                        : isDark
                                        ? "#cbd5e1"
                                        : "#475569"
                                    }
                                  />
                                </PressableScale>
                              )}
                            </View>

                            {isExpanded && !isSyncingTemp && (
                              <View className="flex-row items-center justify-end gap-2 mt-2">
                                {index > 0 && (
                                  <PressableScale
                                    testID={`subtask-up-${subtask.id}`}
                                    onPress={() => handleMoveSubtask(index, -1)}
                                    accessibilityLabel="Move subtask up"
                                    className="w-12 h-12 min-h-[48px] rounded-[8px] bg-white dark:bg-slate-900 justify-center items-center"
                                  >
                                    <ArrowUp
                                      size={15}
                                      color={isDark ? "#cbd5e1" : "#475569"}
                                    />
                                  </PressableScale>
                                )}
                                {index < assignment.subtasks.length - 1 && (
                                  <PressableScale
                                    testID={`subtask-down-${subtask.id}`}
                                    onPress={() => handleMoveSubtask(index, 1)}
                                    accessibilityLabel="Move subtask down"
                                    className="w-12 h-12 min-h-[48px] rounded-[8px] bg-white dark:bg-slate-900 justify-center items-center"
                                  >
                                    <ArrowDown
                                      size={15}
                                      color={isDark ? "#cbd5e1" : "#475569"}
                                    />
                                  </PressableScale>
                                )}
                                <PressableScale
                                  testID={`subtask-edit-${subtask.id}`}
                                  onPress={() => {
                                    setEditingSubtaskId(subtask.id);
                                    setEditingSubtaskTitle(subtask.title);
                                  }}
                                  accessibilityLabel="Edit subtask"
                                  className="w-12 h-12 min-h-[48px] rounded-[8px] bg-white dark:bg-slate-900 justify-center items-center"
                                >
                                  <Pencil
                                    size={15}
                                    color={isDark ? "#cbd5e1" : "#475569"}
                                  />
                                </PressableScale>
                                <PressableScale
                                  testID={`subtask-delete-${subtask.id}`}
                                  onPress={() => deleteSubtaskMutation.mutate(subtask.id)}
                                  accessibilityLabel="Delete subtask"
                                  className="w-12 h-12 min-h-[48px] rounded-[8px] bg-rose-50 dark:bg-rose-950/60 justify-center items-center"
                                >
                                  <Trash2 size={15} color="#e11d48" />
                                </PressableScale>
                              </View>
                            )}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text className="text-sm text-slate-500 dark:text-slate-400 py-2">
                  No subtasks yet. Add your first study step above or switch to AI Tutor for suggestions.
                </Text>
              )}
            </View>
          )}

          {activeTab === "brief" && (
            <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
              <View className="flex-row items-center mb-3">
                <View className="w-8 h-8 rounded-[8px] bg-slate-100 dark:bg-slate-800 justify-center items-center mr-2.5">
                  <FileText size={16} color={isDark ? "#94a3b8" : "#475569"} />
                </View>
                <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                  Original Instructions
                </Text>
              </View>
              <Text className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {assignment.instructions || "No instructions provided."}
              </Text>
            </View>
          )}

          {activeTab === "ai" &&
            (assignment.ai_summary ? (
              <View className="bg-blue-50 dark:bg-slate-900 p-5 rounded-[16px] mb-6">
                <View className="flex-row items-center mb-3">
                  <View className="w-8 h-8 rounded-[8px] bg-blue-600 justify-center items-center mr-2.5">
                    <Sparkles size={16} color="#ffffff" />
                  </View>
                  <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                    AI Analysis & Task Proposals
                  </Text>
                </View>

                <Text className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-4">
                  {assignment.ai_summary.summary}
                </Text>

                {assignment.ai_summary.deadlines &&
                  assignment.ai_summary.deadlines.length > 0 && (
                    <View className="flex-row flex-wrap gap-1.5 mb-4">
                      {assignment.ai_summary.deadlines.map((dl, dlIdx) => (
                        <View
                          key={dlIdx}
                          className="px-2.5 py-1 rounded-[8px] bg-amber-50 dark:bg-amber-950/50"
                        >
                          <Text className="text-xs font-mono font-medium text-amber-800 dark:text-amber-300">
                            Date hint: {dl}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Suggested Action Items
                </Text>
                <View className="gap-2">
                  {assignment.ai_summary.suggested_subtasks.map(
                    (suggestion, index) => {
                      const isAlreadyAdopted = existingSubtaskTitles.has(
                        suggestion.toLowerCase().trim()
                      );
                      const isAdopting = adoptingTitle === suggestion;

                      return (
                        <View
                          key={index}
                          className="flex-row items-center justify-between py-2.5 px-3 rounded-[12px] bg-white dark:bg-slate-800"
                        >
                          <Text
                            className="text-sm text-slate-700 dark:text-slate-300 flex-1 mr-2"
                            numberOfLines={2}
                          >
                            {suggestion}
                          </Text>

                          {isAlreadyAdopted ? (
                            <View className="bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 rounded-[8px]">
                              <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                ✓ In Checklist
                              </Text>
                            </View>
                          ) : (
                            <PressableScale
                              onPress={() =>
                                adoptSubtaskMutation.mutate({
                                  title: suggestion,
                                  tempId: -Date.now(),
                                })
                              }
                              disabled={isAdopting}
                              className="bg-blue-600 px-3.5 min-h-[48px] rounded-[8px] flex-row items-center justify-center"
                            >
                              {isAdopting ? (
                                <ActivityIndicator size="small" color="#ffffff" />
                              ) : (
                                <>
                                  <Plus size={14} color="#ffffff" />
                                  <Text className="text-xs font-semibold text-white ml-1">
                                    Adopt
                                  </Text>
                                </>
                              )}
                            </PressableScale>
                          )}
                        </View>
                      );
                    }
                  )}
                </View>

                <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-4 leading-4">
                  AI Disclaimer: Generated as a study aid only — verify against the original professor instructions and official deadline.
                </Text>
              </View>
            ) : (
              <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
                <View className="flex-row items-center mb-2">
                  <View className="w-8 h-8 rounded-[8px] bg-blue-50 dark:bg-blue-950/60 justify-center items-center mr-2.5">
                    <Sparkles size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
                  </View>
                  <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                    AI Study Assistant
                  </Text>
                </View>
                <Text className="text-xs text-slate-500 dark:text-slate-400 mb-3.5 leading-5">
                  Generate a structured summary, key requirements, and checklist subtasks from these instructions.
                </Text>
                <PressableScale
                  onPress={() => {
                    if (!generateAiMutation.isPending) generateAiMutation.mutate();
                  }}
                  disabled={generateAiMutation.isPending}
                  className="w-full bg-blue-600 min-h-[48px] py-3 rounded-[12px] flex-row items-center justify-center"
                >
                  {generateAiMutation.isPending ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Sparkles size={16} color="#ffffff" />
                      <Text className="text-white font-semibold text-sm ml-2">
                        Generate AI Breakdown
                      </Text>
                    </>
                  )}
                </PressableScale>
              </View>
            ))}
        </AnimatedContentFade>
      </ScrollView>
    </SafeAreaView>
  );
}
