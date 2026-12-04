import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Linking,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { showAlertDialog } from "@/stores/dialogStore";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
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
import {
  AnimatedCheckBounce,
  AnimatedContentFade,
  AnimatedProgressBar,
  AnimatedSegmentedControl,
  AnimatedSkeletonBlock,
  PressableRow,
  SpinningIcon,
} from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import { SemanticBadge, type SemanticTone } from "@/components/SemanticBadge";
import { EASE_OUT, SPRING_CHECK, TIMING_MICRO } from "@/constants/motion";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import {
  findCachedAssignmentPreview,
  optimisticallyRemoveAssignment,
  patchAssignmentSubtaskCounts,
  type AnalysisStatus,
  type Attachment,
} from "@/services/assignmentCache";
import { queryKeys } from "@/services/queryKeys";
import { apiClient } from "@/services/apiClient";
import { cleanAiText } from "@/utils/aiTextFormat";

interface Subtask {
  id: number;
  title: string;
  is_done: boolean;
  sort_order: number;
}

interface PersonalNote {
  id: number;
  body: string;
  created_at: string;
}

interface AiSummary {
  summary: string;
  requirements: string[];
  deadlines: string[];
  suggested_subtasks: string[];
  model: string;
  status?: AnalysisStatus;
  error_message?: string;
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
  notes?: PersonalNote[];
  attachments?: Attachment[];
  ai_summary: AiSummary | null;
}

const ATTACHMENT_KIND_LABELS: Record<string, string> = {
  RUBRIC: "Rubric",
  SPEC: "Spec",
  TEMPLATE: "Template",
  LINK: "Link",
};

function formatAttachmentKind(kind: string): string {
  return ATTACHMENT_KIND_LABELS[kind.toUpperCase()] ?? kind;
}

type DetailTab = "checklist" | "brief" | "ai";

const PRIORITY_BADGE: Record<string, { label: string; tone: SemanticTone }> = {
  URGENT: {
    label: "Urgent",
    tone: "danger",
  },
  HIGH: {
    label: "High",
    tone: "danger",
  },
  MEDIUM: {
    label: "Medium",
    tone: "warning",
  },
  MED: {
    label: "Medium",
    tone: "warning",
  },
  LOW: {
    label: "Low",
    tone: "neutral",
  },
};

function AnimatedMoreTrigger({
  expanded,
  onPress,
  isDark,
  testID,
}: {
  expanded: boolean;
  onPress: () => void;
  isDark: boolean;
  testID: string;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const rotation = useSharedValue(expanded ? 90 : 0);

  useEffect(() => {
    const target = expanded ? 90 : 0;
    rotation.set(reducedMotion ? target : withTiming(target, TIMING_MICRO));
  }, [expanded, reducedMotion, rotation]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));

  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      accessibilityLabel="Toggle subtask actions"
      className={`w-12 h-12 min-h-[48px] rounded-full justify-center items-center ${
        expanded ? "bg-slate-100 dark:bg-slate-800" : "bg-transparent"
      }`}
    >
      <Animated.View style={iconStyle}>
        <MoreHorizontal
          size={16}
          color={expanded ? "#2563eb" : isDark ? "#cbd5e1" : "#475569"}
        />
      </Animated.View>
    </PressableScale>
  );
}

function AnimatedValuePop({
  triggerKey,
  children,
}: {
  triggerKey: string;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const scale = useSharedValue(1);
  const isFirstRef = useRef(true);

  useEffect(() => {
    if (isFirstRef.current) {
      isFirstRef.current = false;
      return;
    }
    if (!reducedMotion) {
      scale.set(0.92);
      scale.set(withSpring(1, SPRING_CHECK));
    }
  }, [reducedMotion, scale, triggerKey]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

function AnimatedOpacityButton({
  disabled,
  children,
}: {
  disabled: boolean;
  children: React.ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const opacity = useSharedValue(disabled ? 0.4 : 1);

  useEffect(() => {
    const target = disabled ? 0.4 : 1;
    opacity.set(reducedMotion ? target : withTiming(target, TIMING_MICRO));
  }, [disabled, opacity, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

export default function AssignmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isDark = useResolvedDark();
  const reducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<DetailTab>("checklist");
  const [nowMs] = useState(() => Date.now());
  const [expandedSubtaskId, setExpandedSubtaskId] = useState<number | null>(null);
  const [adoptingTitle, setAdoptingTitle] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newNoteBody, setNewNoteBody] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editingNoteBody, setEditingNoteBody] = useState("");
  const [editingSubtaskId, setEditingSubtaskId] = useState<number | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState("");
  const prevAllDoneRef = useRef(false);
  const nextTempIdRef = useRef(-1);

  const detailKey = queryKeys.assignments.detail(id);
  const {
    data: assignment,
    isLoading,
    isPlaceholderData,
  } = useQuery<AssignmentDetail>({
    queryKey: detailKey,
    queryFn: async () => {
      const res = await apiClient.get(`/assignments/${id}/`);
      return res.data;
    },
    placeholderData: () =>
      findCachedAssignmentPreview(queryClient, id) as AssignmentDetail | undefined,
    refetchInterval: (query) => {
      const summaryStatus = query.state.data?.ai_summary?.status;
      return summaryStatus === "QUEUED" || summaryStatus === "ANALYZING" ? 3000 : false;
    },
  });

  const syncSubtaskCountsToLists = (subtasks: Subtask[]) => {
    const completed = subtasks.filter((s) => s.is_done).length;
    patchAssignmentSubtaskCounts(queryClient, Number(id), subtasks.length, completed);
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
      await queryClient.cancelQueries({ queryKey: detailKey });
      queryClient.setQueryData<AssignmentDetail>(detailKey, (current) => {
        if (!current) return current;
        const nextSubtasks = current.subtasks.map((st) =>
          st.id === subtask.id ? { ...st, is_done: !st.is_done } : st
        );
        syncSubtaskCountsToLists(nextSubtasks);
        return { ...current, subtasks: nextSubtasks };
      });
      return { subtaskId: subtask.id, prevDone: subtask.is_done };
    },
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) => {
          if (!current) return current;
          const nextSubtasks = current.subtasks.map((st) =>
            st.id === updated.id ? updated : st
          );
          syncSubtaskCountsToLists(nextSubtasks);
          return { ...current, subtasks: nextSubtasks };
        });
      }
    },
    onError: (_err, _subtask, context) => {
      if (context) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) => {
          if (!current) return current;
          const nextSubtasks = current.subtasks.map((st) =>
            st.id === context.subtaskId ? { ...st, is_done: context.prevDone } : st
          );
          syncSubtaskCountsToLists(nextSubtasks);
          return { ...current, subtasks: nextSubtasks };
        });
      }
      showAlertDialog("Error", "Could not toggle subtask status.");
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
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) => {
          if (!current) return current;
          const nextSubtasks = current.subtasks.map((st) =>
            st.id === context.tempId ? created : st
          );
          syncSubtaskCountsToLists(nextSubtasks);
          return { ...current, subtasks: nextSubtasks };
        });
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      if (context?.title) {
        setNewSubtaskTitle(context.title);
      }
      showAlertDialog("Error", "Could not add subtask.");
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
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) =>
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
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      showAlertDialog("Error", "Could not update subtask.");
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
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) =>
          current ? { ...current, subtasks: ordered } : current
        );
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      showAlertDialog("Error", "Could not reorder subtasks.");
    },
  });

  // Mutation: Delete subtask (optimistic frame-0)
  const deleteSubtaskMutation = useMutation({
    mutationFn: async (subtaskId: number) => {
      await apiClient.delete(`/assignments/subtasks/${subtaskId}/`);
    },
    onMutate: async (subtaskId) => {
      Haptics.selectionAsync().catch(() => {});
      setExpandedSubtaskId(null);
      await queryClient.cancelQueries({ queryKey: ["assignment", id] });
      const previous = queryClient.getQueryData<AssignmentDetail>(["assignment", id]);
      if (previous) {
        const nextSubtasks = previous.subtasks.filter((st) => st.id !== subtaskId);
        queryClient.setQueryData<AssignmentDetail>(detailKey, {
          ...previous,
          subtasks: nextSubtasks,
        });
        syncSubtaskCountsToLists(nextSubtasks);
      }
      return { previous };
    },
    onSuccess: () => {},
    onError: (_err, _subtaskId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
        syncSubtaskCountsToLists(context.previous.subtasks);
      }
      showAlertDialog("Error", "Could not delete subtask.");
    },
  });

  // Mutation: Create personal note (optimistic frame-0 + in-place reconciliation)
  const createNoteMutation = useMutation({
    mutationFn: async ({ body }: { body: string; tempId: number }) => {
      const res = await apiClient.post<PersonalNote>(`/assignments/${id}/notes/`, {
        body,
      });
      return res.data;
    },
    onMutate: async ({ body, tempId }) => {
      Haptics.selectionAsync().catch(() => {});
      setNewNoteBody("");
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<AssignmentDetail>(detailKey);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, {
          ...previous,
          notes: [
            { id: tempId, body, created_at: new Date().toISOString() },
            ...(previous.notes ?? []),
          ],
        });
      }
      return { previous, tempId, body };
    },
    onSuccess: (created, _vars, context) => {
      if (created?.id && context) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) =>
          current
            ? {
                ...current,
                notes: (current.notes ?? []).map((n) =>
                  n.id === context.tempId ? created : n
                ),
              }
            : current
        );
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
      if (context?.body) {
        setNewNoteBody(context.body);
      }
      showAlertDialog("Error", "Could not save personal note.");
    },
  });

  // Mutation: Update personal note (optimistic frame-0 + in-place reconciliation)
  const updateNoteMutation = useMutation({
    mutationFn: async ({ noteId, body }: { noteId: number; body: string }) => {
      const res = await apiClient.patch<PersonalNote>(
        `/assignments/notes/${noteId}/`,
        { body }
      );
      return res.data;
    },
    onMutate: async ({ noteId, body }) => {
      setEditingNoteId(null);
      setEditingNoteBody("");
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<AssignmentDetail>(detailKey);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, {
          ...previous,
          notes: (previous.notes ?? []).map((n) =>
            n.id === noteId ? { ...n, body } : n
          ),
        });
      }
      return { previous };
    },
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) =>
          current
            ? {
                ...current,
                notes: (current.notes ?? []).map((n) =>
                  n.id === updated.id ? updated : n
                ),
              }
            : current
        );
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
      showAlertDialog("Error", "Could not update personal note.");
    },
  });

  // Mutation: Delete personal note (optimistic frame-0)
  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      await apiClient.delete(`/assignments/notes/${noteId}/`);
    },
    onMutate: async (noteId) => {
      Haptics.selectionAsync().catch(() => {});
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<AssignmentDetail>(detailKey);
      if (previous) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, {
          ...previous,
          notes: (previous.notes ?? []).filter((n) => n.id !== noteId),
        });
      }
      return { previous };
    },
    onError: (_err, _noteId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
      showAlertDialog("Error", "Could not delete personal note.");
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
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) => {
          if (!current) return current;
          const nextSubtasks = current.subtasks.map((st) =>
            st.id === context.tempId ? created : st
          );
          syncSubtaskCountsToLists(nextSubtasks);
          return { ...current, subtasks: nextSubtasks };
        });
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["assignment", id], context.previous);
      }
      showAlertDialog("Error", "Could not adopt suggested subtask.");
    },
    onSettled: () => {
      setAdoptingTitle(null);
    },
  });

  // Mutation: Delete assignment (optimistic removal + rollback on failure)
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/assignments/${id}/`);
    },
    onMutate: () => {
      const rollback = optimisticallyRemoveAssignment(queryClient, Number(id));
      router.back();
      return { rollback };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.workloadMetrics });
      queryClient.invalidateQueries({ queryKey: queryKeys.subjects });
      queryClient.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
      queryClient.invalidateQueries({ queryKey: queryKeys.notificationHistory });
    },
    onError: (_err, _vars, context) => {
      context?.rollback?.();
      showAlertDialog("Delete Failed", "Could not delete this assignment.");
    },
  });

  const handleConfirmDelete = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlertDialog(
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
      const res = await apiClient.post(`/assistant/analyze/${id}/`, undefined, {
        timeout: 30000,
      });
      return res.data as {
        id: number;
        summary: string;
        requirements?: string[];
        deadlines?: string[];
        suggested_subtasks?: string[];
        model?: string;
        status?: AnalysisStatus;
        error_message?: string;
        created_at?: string;
      };
    },
    onSuccess: (createdSummary) => {
      if (createdSummary?.id !== undefined || createdSummary?.status) {
        queryClient.setQueryData<AssignmentDetail>(detailKey, (current) =>
          current
            ? {
                ...current,
                ai_summary: {
                  id: createdSummary.id,
                  summary: createdSummary.summary ?? "",
                  requirements: createdSummary.requirements ?? [],
                  deadlines: createdSummary.deadlines ?? [],
                  suggested_subtasks: createdSummary.suggested_subtasks ?? [],
                  model: createdSummary.model ?? "gemini",
                  status: createdSummary.status ?? "COMPLETED",
                  error_message: createdSummary.error_message ?? "",
                  created_at: createdSummary.created_at ?? new Date().toISOString(),
                },
              }
            : current
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: detailKey });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
    },
    onError: () => {
      showAlertDialog("Analysis Failed", "Could not generate AI breakdown right now.");
    },
  });

  const handleAddSubtask = () => {
    const cleaned = newSubtaskTitle.trim();
    if (!cleaned) return;
    createSubtaskMutation.mutate({ title: cleaned, tempId: nextTempIdRef.current-- });
  };

  const handleAddNote = () => {
    const cleaned = newNoteBody.trim();
    if (!cleaned) return;
    createNoteMutation.mutate({ body: cleaned, tempId: nextTempIdRef.current-- });
  };

  const handleSaveNoteEdit = (noteId: number) => {
    const cleaned = editingNoteBody.trim();
    if (!cleaned || noteId < 0) return;
    updateNoteMutation.mutate({ noteId, body: cleaned });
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
    Haptics.selectionAsync().catch(() => {});
    setExpandedSubtaskId((prev) => (prev === subtaskId ? null : subtaskId));
  };

  const completedCount = assignment?.subtasks.filter((s) => s.is_done).length ?? 0;
  const totalCount = assignment?.subtasks.length ?? 0;
  const isAllDone = totalCount > 0 && completedCount === totalCount;

  useEffect(() => {
    const wasAllDone = prevAllDoneRef.current;
    prevAllDoneRef.current = isAllDone;
    if (!wasAllDone && isAllDone) {
      Haptics.notificationAsync?.(
        Haptics.NotificationFeedbackType?.Success
      )?.catch?.(() => {});
    }
  }, [isAllDone]);

  if (isLoading) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        className="flex-1 bg-slate-100 dark:bg-[#090d16] px-5 pt-3"
      >
        <View className="flex-row items-center justify-between mb-4">
          <AnimatedSkeletonBlock className="w-12 h-12 rounded-[12px]" />
          <View className="flex-row gap-2.5">
            <AnimatedSkeletonBlock className="w-20 h-12 rounded-[12px]" />
            <AnimatedSkeletonBlock className="w-12 h-12 rounded-[12px]" />
          </View>
        </View>
        <AnimatedSkeletonBlock className="h-44 w-full mb-4" />
        <AnimatedSkeletonBlock className="h-12 w-full rounded-[12px] mb-4" />
        <AnimatedSkeletonBlock className="h-56 w-full" />
      </SafeAreaView>
    );
  }

  if (!assignment) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        className="flex-1 justify-center items-center bg-slate-100 dark:bg-[#090d16] p-6"
      >
        <Text className="text-base font-semibold text-slate-600 dark:text-slate-300 mb-4">
          Assignment not found.
        </Text>
        <PressableScale
          haptic="selection"
          onPress={() => router.back()}
          className="bg-blue-600 px-5 min-h-[48px] rounded-[12px] justify-center items-center"
        >
          <Text className="text-white font-semibold text-sm">Go Back</Text>
        </PressableScale>
      </SafeAreaView>
    );
  }

  const existingSubtaskTitles = new Set(
    assignment.subtasks.map((s) => s.title.toLowerCase().trim())
  );
  const progressRatio = totalCount > 0 ? completedCount / totalCount : 0;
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
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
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
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              router.back();
            }}
            accessibilityLabel="Go back"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#090d16"} />
          </PressableScale>

          <View className="flex-row items-center gap-2.5">
            <PressableScale
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push(`/assignment/${assignment.id}/edit`);
              }}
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
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180).easing(EASE_OUT)}
          className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4"
        >
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 mr-2">
              {assignment.subject ? (
                <SemanticBadge
                  label={assignment.subject.name}
                  dotColor={assignment.subject.color}
                  variant="inline"
                  truncate
                />
              ) : (
                <SemanticBadge label="General" variant="inline" />
              )}
            </View>

            <View className="flex-row items-center gap-1.5 flex-shrink-0">
              <SemanticBadge label={pBadge.label} tone={pBadge.tone} />
              <SemanticBadge
                label={assignment.status.label}
                tone={
                  assignment.status.code === "COMPLETED"
                    ? "success"
                    : assignment.status.code === "IN_PROGRESS"
                    ? "info"
                    : "neutral"
                }
              />
            </View>
          </View>

          <Text className="text-2xl font-bold text-[#090d16] dark:text-[#f8fafc] mb-3">
            {assignment.title}
          </Text>

          <View className="flex-row items-center justify-between flex-wrap gap-2 mb-4">
            <SemanticBadge
              label={
                assignment.due_at
                  ? new Date(assignment.due_at).toLocaleString()
                  : "No deadline"
              }
              tone={isOverdue ? "danger" : "neutral"}
              icon={
                <Calendar
                  size={13}
                  color={isOverdue ? "#e11d48" : isDark ? "#94a3b8" : "#64748b"}
                />
              }
              mono
            />

            {assignment.teams_url ? (
              <PressableScale
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  Linking.openURL(assignment.teams_url).catch(() => {});
                }}
                className="flex-row items-center min-h-[48px] px-2"
              >
                <ExternalLink size={14} color={isDark ? "#60a5fa" : "#2563eb"} />
                <Text className="text-xs font-semibold text-blue-600 dark:text-blue-400 ml-1.5">
                  Open in Teams
                </Text>
              </PressableScale>
            ) : null}
          </View>

          {/* Live Study Progress Meter */}
          <View className="h-px bg-slate-100 dark:bg-slate-800 mb-4" />
          <View>
            <View className="flex-row items-center justify-between mb-2">
              <AnimatedValuePop triggerKey={String(isAllDone)}>
                <Text
                  className={`text-xs font-bold uppercase tracking-wider ${
                    isAllDone
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {isAllDone ? "All steps complete" : "Study Progress"}
                </Text>
              </AnimatedValuePop>
              <AnimatedValuePop triggerKey={`${completedCount}/${totalCount}`}>
                <Text
                  testID="subtask-ratio-badge"
                  className="text-xs font-mono font-bold text-[#090d16] dark:text-[#f8fafc]"
                >
                  {completedCount}/{totalCount}
                </Text>
              </AnimatedValuePop>
            </View>
            <AnimatedProgressBar
              testID="study-progress-bar"
              progress={progressRatio}
              completed={isAllDone}
            />
          </View>
        </Animated.View>

        {/* Animated Segmented Workspace Tabs (Uxcel / Mimo pattern) */}
        <AnimatedSegmentedControl<DetailTab>
          value={activeTab}
          onChange={(nextTab) => {
            Haptics.selectionAsync().catch(() => {});
            setActiveTab(nextTab);
          }}
          className="mb-4"
          options={[
            { key: "checklist", label: "Checklist", testID: "detail-tab-checklist" },
            { key: "brief", label: "Brief", testID: "detail-tab-brief" },
            { key: "ai", label: "AI Tutor", testID: "detail-tab-ai" },
          ]}
        />

        {/* Active Tab Workspace */}
        <AnimatedContentFade transitionKey={isPlaceholderData ? "placeholder" : activeTab}>
          {isPlaceholderData ? (
            <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6 gap-3">
              <AnimatedSkeletonBlock className="h-12 w-full rounded-[12px]" />
              <AnimatedSkeletonBlock className="h-32 w-full rounded-[12px]" />
            </View>
          ) : null}
          {!isPlaceholderData && activeTab === "checklist" && (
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
                <AnimatedOpacityButton disabled={!newSubtaskTitle.trim()}>
                  <PressableScale
                    testID="add-subtask-button"
                    onPress={handleAddSubtask}
                    disabled={!newSubtaskTitle.trim()}
                    accessibilityLabel="Add subtask"
                    className="w-12 h-12 min-h-[48px] rounded-full bg-blue-600 justify-center items-center"
                  >
                    <Plus size={18} color="#ffffff" />
                  </PressableScale>
                </AnimatedOpacityButton>
              </View>

              {assignment.subtasks.length > 0 ? (
                <View>
                  {assignment.subtasks.map((subtask, index) => {
                    const isEditing = editingSubtaskId === subtask.id;
                    const isSyncingTemp = subtask.id < 0;
                    const isExpanded = expandedSubtaskId === subtask.id;
                    return (
                      <Animated.View
                        key={subtask.id}
                        layout={
                          reducedMotion
                            ? undefined
                            : LinearTransition.duration(220).easing(EASE_OUT)
                        }
                        entering={
                          reducedMotion ? undefined : FadeIn.duration(180)
                        }
                        exiting={
                          reducedMotion ? undefined : FadeOut.duration(140)
                        }
                        className={index > 0 ? "mt-2 py-1.5" : "py-1.5"}
                      >
                        {isEditing ? (
                          <Animated.View
                            entering={
                              reducedMotion ? undefined : FadeIn.duration(160)
                            }
                            className="flex-row items-center gap-2 py-1"
                          >
                            <TextInput
                              testID={`subtask-edit-input-${subtask.id}`}
                              value={editingSubtaskTitle}
                              onChangeText={setEditingSubtaskTitle}
                              autoFocus
                              returnKeyType="done"
                              onSubmitEditing={() => handleSaveSubtaskEdit(subtask.id)}
                              className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3 text-sm text-[#090d16] dark:text-[#f8fafc]"
                            />
                            <PressableScale
                              testID={`subtask-save-${subtask.id}`}
                              onPress={() => handleSaveSubtaskEdit(subtask.id)}
                              accessibilityLabel="Save subtask title"
                              className="w-12 h-12 min-h-[48px] rounded-full bg-blue-600 justify-center items-center"
                            >
                              <Check size={16} color="#ffffff" />
                            </PressableScale>
                            <PressableScale
                              onPress={() => {
                                Haptics.selectionAsync().catch(() => {});
                                setEditingSubtaskId(null);
                                setEditingSubtaskTitle("");
                              }}
                              accessibilityLabel="Cancel editing subtask"
                              className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                            >
                              <X size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                            </PressableScale>
                          </Animated.View>
                        ) : (
                          <View>
                            <View className="flex-row items-center">
                              <PressableRow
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
                              </PressableRow>

                              {!isSyncingTemp && (
                                <AnimatedMoreTrigger
                                  testID={`subtask-actions-${subtask.id}`}
                                  expanded={isExpanded}
                                  onPress={() => handleToggleActionsTray(subtask.id)}
                                  isDark={isDark}
                                />
                              )}
                            </View>

                            {isExpanded && !isSyncingTemp && (
                              <Animated.View
                                entering={
                                  reducedMotion ? undefined : FadeIn.duration(160)
                                }
                                exiting={
                                  reducedMotion ? undefined : FadeOut.duration(120)
                                }
                                className="flex-row items-center justify-end gap-2 pt-0.5 pb-1.5"
                              >
                                {index > 0 && (
                                  <PressableScale
                                    testID={`subtask-up-${subtask.id}`}
                                    onPress={() => handleMoveSubtask(index, -1)}
                                    accessibilityLabel="Move subtask up"
                                    className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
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
                                    className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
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
                                    Haptics.selectionAsync().catch(() => {});
                                    setEditingSubtaskId(subtask.id);
                                    setEditingSubtaskTitle(subtask.title);
                                  }}
                                  accessibilityLabel="Edit subtask"
                                  className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                                >
                                  <Pencil
                                    size={15}
                                    color={isDark ? "#cbd5e1" : "#475569"}
                                  />
                                </PressableScale>
                                <PressableScale
                                  testID={`subtask-delete-${subtask.id}`}
                                  onPress={() => {
                                    Haptics.impactAsync(
                                      Haptics.ImpactFeedbackStyle.Medium
                                    ).catch(() => {});
                                    deleteSubtaskMutation.mutate(subtask.id);
                                  }}
                                  accessibilityLabel="Delete subtask"
                                  className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                                >
                                  <Trash2 size={15} color="#e11d48" />
                                </PressableScale>
                              </Animated.View>
                            )}
                          </View>
                        )}
                      </Animated.View>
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
            <>
              <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
                <View className="flex-row items-center mb-3">
                  <View className="mr-2">
                    <FileText size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                  </View>
                  <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                    Original Instructions
                  </Text>
                </View>
                <Text className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {assignment.instructions || "No instructions provided."}
                </Text>
              </View>

              <View
                testID="assignment-notes-section"
                className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6"
              >
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center">
                    <View className="mr-2">
                      <FileText size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                    </View>
                    <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                      Personal Notes
                    </Text>
                  </View>
                  <SemanticBadge
                    label={String(assignment.notes?.length ?? 0)}
                    tone="neutral"
                    mono
                  />
                </View>

                <View className="flex-row items-center gap-2 mb-3.5">
                  <TextInput
                    testID="add-note-input"
                    value={newNoteBody}
                    onChangeText={setNewNoteBody}
                    placeholder="Add a personal note..."
                    placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
                    returnKeyType="done"
                    blurOnSubmit={false}
                    onSubmitEditing={handleAddNote}
                    className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3.5 py-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
                  />
                  <AnimatedOpacityButton disabled={!newNoteBody.trim()}>
                    <PressableScale
                      testID="add-note-button"
                      onPress={handleAddNote}
                      disabled={!newNoteBody.trim()}
                      accessibilityLabel="Add personal note"
                      className="w-12 h-12 min-h-[48px] rounded-full bg-blue-600 justify-center items-center"
                    >
                      <Plus size={18} color="#ffffff" />
                    </PressableScale>
                  </AnimatedOpacityButton>
                </View>

                {(assignment.notes?.length ?? 0) > 0 ? (
                  <View className="gap-2.5">
                    {assignment.notes!.map((note) => {
                      const isSyncingTemp = note.id < 0;
                      const isEditingNote = editingNoteId === note.id;
                      return (
                        <View
                          key={note.id}
                          testID={`personal-note-${note.id}`}
                          className="rounded-[12px] bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5"
                        >
                          {isEditingNote ? (
                            <View className="flex-row items-center gap-2">
                              <TextInput
                                testID={`personal-note-edit-input-${note.id}`}
                                value={editingNoteBody}
                                onChangeText={setEditingNoteBody}
                                autoFocus
                                returnKeyType="done"
                                onSubmitEditing={() => handleSaveNoteEdit(note.id)}
                                className="flex-1 bg-white dark:bg-slate-900 rounded-[12px] min-h-[48px] px-3 text-sm text-[#090d16] dark:text-[#f8fafc]"
                              />
                              <PressableScale
                                testID={`personal-note-save-${note.id}`}
                                onPress={() => handleSaveNoteEdit(note.id)}
                                accessibilityLabel="Save personal note"
                                className="w-12 h-12 min-h-[48px] rounded-full bg-blue-600 justify-center items-center"
                              >
                                <Check size={16} color="#ffffff" />
                              </PressableScale>
                              <PressableScale
                                onPress={() => {
                                  Haptics.selectionAsync().catch(() => {});
                                  setEditingNoteId(null);
                                  setEditingNoteBody("");
                                }}
                                accessibilityLabel="Cancel editing personal note"
                                className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                              >
                                <X size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                              </PressableScale>
                            </View>
                          ) : (
                            <View className="flex-row items-center justify-between">
                              <Text className="flex-1 text-sm text-slate-700 dark:text-slate-200 pr-2 leading-relaxed">
                                {note.body}
                              </Text>
                              <View className="flex-row items-center">
                                <PressableScale
                                  testID={`personal-note-edit-${note.id}`}
                                  disabled={isSyncingTemp}
                                  onPress={() => {
                                    Haptics.selectionAsync().catch(() => {});
                                    setEditingNoteId(note.id);
                                    setEditingNoteBody(note.body);
                                  }}
                                  accessibilityLabel="Edit personal note"
                                  className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                                >
                                  <Pencil size={15} color={isDark ? "#94a3b8" : "#64748b"} />
                                </PressableScale>
                                <PressableScale
                                  testID={`personal-note-delete-${note.id}`}
                                  disabled={isSyncingTemp}
                                  onPress={() => deleteNoteMutation.mutate(note.id)}
                                  accessibilityLabel="Delete personal note"
                                  className="w-12 h-12 min-h-[48px] rounded-full bg-transparent justify-center items-center"
                                >
                                  <Trash2 size={15} color="#e11d48" />
                                </PressableScale>
                              </View>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <Text className="text-sm text-slate-500 dark:text-slate-400 py-1">
                    No personal notes yet. Jot down study reminders or clarifications above.
                  </Text>
                )}
              </View>

              {(assignment.attachments?.length ?? 0) > 0 && (
                <View
                  testID="assignment-attachments-section"
                  className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6"
                >
                  <View className="flex-row items-center justify-between mb-3">
                    <View className="flex-row items-center">
                      <View className="mr-2">
                        <FileText size={16} color={isDark ? "#94a3b8" : "#64748b"} />
                      </View>
                      <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                        Attachments
                      </Text>
                    </View>
                    <SemanticBadge
                      label={String(assignment.attachments!.length)}
                      tone="neutral"
                      mono
                    />
                  </View>
                  <View className="gap-2.5">
                    {assignment.attachments!.map((att) => {
                      const isHttpUrl = /^https?:\/\//i.test(att.url_or_drive_id);
                      return (
                        <PressableScale
                          key={att.id}
                          testID={`attachment-item-${att.id}`}
                          disabled={!isHttpUrl}
                          onPress={() => {
                            if (!isHttpUrl) return;
                            Haptics.selectionAsync().catch(() => {});
                            WebBrowser.openBrowserAsync(att.url_or_drive_id).catch(
                              () => {
                                showAlertDialog(
                                  "Unable to Open Attachment",
                                  "Check your connection or open this resource directly in Microsoft Teams."
                                );
                              }
                            );
                          }}
                          className="min-h-[48px] rounded-[12px] bg-slate-50 dark:bg-slate-800 px-3.5 py-3 flex-row items-center justify-between"
                        >
                          <View className="flex-1 pr-3">
                            <Text
                              className="text-sm font-semibold text-[#090d16] dark:text-[#f8fafc]"
                              numberOfLines={2}
                            >
                              {att.label}
                            </Text>
                            <View className="flex-row flex-wrap items-center gap-1.5 mt-1.5">
                              <SemanticBadge
                                label={formatAttachmentKind(att.kind)}
                                tone="neutral"
                              />
                              {att.added_by === "TEAMS" ? (
                                <SemanticBadge label="Read-only" tone="info" />
                              ) : null}
                            </View>
                          </View>
                          {isHttpUrl ? (
                            <ExternalLink
                              size={16}
                              color={isDark ? "#60a5fa" : "#2563eb"}
                            />
                          ) : null}
                        </PressableScale>
                      );
                    })}
                  </View>
                </View>
              )}
            </>
          )}

          {activeTab === "ai" &&
            (assignment.ai_summary ? (
              <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center">
                    <View className="mr-2">
                      <Sparkles size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
                    </View>
                    <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                      AI Analysis & Task Proposals
                    </Text>
                  </View>
                  {(assignment.ai_summary.status === "QUEUED" ||
                    assignment.ai_summary.status === "ANALYZING") && (
                    <SemanticBadge
                      label={
                        assignment.ai_summary.status === "ANALYZING"
                          ? "Analyzing..."
                          : "Queued"
                      }
                      tone="info"
                    />
                  )}
                  {assignment.ai_summary.status === "FAILED" && (
                    <SemanticBadge label="Failed" tone="danger" />
                  )}
                </View>

                {(assignment.ai_summary.status === "QUEUED" ||
                  assignment.ai_summary.status === "ANALYZING") && (
                  <View className="flex-row items-center gap-2.5 bg-blue-50 dark:bg-blue-950/50 rounded-[12px] p-3 mb-4">
                    <ActivityIndicator
                      size="small"
                      color={isDark ? "#60a5fa" : "#2563eb"}
                    />
                    <Text className="text-xs text-slate-700 dark:text-slate-200 flex-1">
                      Generating structured breakdown in the background...
                    </Text>
                  </View>
                )}

                {assignment.ai_summary.status === "FAILED" && (
                  <View className="bg-rose-50 dark:bg-rose-950/50 rounded-[12px] p-3.5 mb-4">
                    <Text className="text-xs text-rose-700 dark:text-rose-200 mb-2.5">
                      {assignment.ai_summary.error_message ||
                        "Could not generate AI breakdown right now."}
                    </Text>
                    <PressableScale
                      onPress={() => {
                        if (!generateAiMutation.isPending) generateAiMutation.mutate();
                      }}
                      disabled={generateAiMutation.isPending}
                      className="bg-rose-600 min-h-[48px] px-4 rounded-[12px] flex-row items-center justify-center self-start"
                    >
                      {generateAiMutation.isPending ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text className="text-xs font-semibold text-white">
                          Retry Analysis
                        </Text>
                      )}
                    </PressableScale>
                  </View>
                )}

                {Boolean(assignment.ai_summary.summary) && (
                  <Text className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-4">
                    {cleanAiText(assignment.ai_summary.summary)}
                  </Text>
                )}

                {assignment.ai_summary.deadlines &&
                  assignment.ai_summary.deadlines.length > 0 && (
                    <View className="flex-row flex-wrap gap-1.5 mb-4">
                      {assignment.ai_summary.deadlines.map((dl, dlIdx) => (
                        <SemanticBadge
                          key={dlIdx}
                          label={`Date hint: ${dl}`}
                          tone="warning"
                          mono
                        />
                      ))}
                    </View>
                  )}

                {assignment.ai_summary.suggested_subtasks.length > 0 && (
                  <>
                    <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Suggested Action Items
                    </Text>
                    <View>
                      {assignment.ai_summary.suggested_subtasks.map(
                    (suggestion, index) => {
                      const isAlreadyAdopted = existingSubtaskTitles.has(
                        suggestion.toLowerCase().trim()
                      );
                      const isAdopting = adoptingTitle === suggestion;

                      return (
                        <Animated.View
                          key={index}
                          layout={
                            reducedMotion
                              ? undefined
                              : LinearTransition.duration(200).easing(EASE_OUT)
                          }
                          className={`flex-row items-center justify-between py-2.5 px-3 rounded-[12px] bg-slate-50 dark:bg-slate-800/50 ${
                            index > 0 ? "mt-2" : ""
                          }`}
                        >
                          <Text
                            className="text-sm text-slate-700 dark:text-slate-300 flex-1 mr-2"
                            numberOfLines={2}
                          >
                            {cleanAiText(suggestion)}
                          </Text>

                          {isAlreadyAdopted ? (
                            <Animated.View
                              entering={
                                reducedMotion ? undefined : FadeIn.duration(180)
                              }
                            >
                              <SemanticBadge label="In Checklist" tone="success" />
                            </Animated.View>
                          ) : (
                            <PressableScale
                              onPress={() =>
                                adoptSubtaskMutation.mutate({
                                  title: suggestion,
                                  tempId: nextTempIdRef.current--,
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
                        </Animated.View>
                      );
                    }
                  )}
                    </View>
                  </>
                )}

                <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-4 leading-4">
                  AI Disclaimer: Generated as a study aid only. Verify against the original professor instructions and official deadline.
                </Text>
              </View>
            ) : (
              <View className="bg-white dark:bg-slate-900 p-5 rounded-[16px] mb-6">
                <View className="flex-row items-center mb-2">
                  <View className="mr-2">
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
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                      () => {}
                    );
                    if (!generateAiMutation.isPending) generateAiMutation.mutate();
                  }}
                  disabled={generateAiMutation.isPending}
                  className="w-full bg-blue-600 min-h-[48px] py-3 rounded-[12px] flex-row items-center justify-center"
                >
                  <SpinningIcon spinning={generateAiMutation.isPending}>
                    <Sparkles size={16} color="#ffffff" />
                  </SpinningIcon>
                  <Text className="text-white font-semibold text-sm ml-2">
                    {generateAiMutation.isPending
                      ? "Generating Breakdown..."
                      : "Generate AI Breakdown"}
                  </Text>
                </PressableScale>
              </View>
            ))}
        </AnimatedContentFade>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
