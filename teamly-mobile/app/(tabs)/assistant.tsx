import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  Clock,
  Plus,
  ThumbsUp,
  ThumbsDown,
  ChevronRight,
  Brain,
  Zap,
  CheckCircle2,
  X,
  Lightbulb,
  AlertCircle,
  RotateCw,
} from "lucide-react-native";
import { PressableScale } from "@/components/PressableScale";
import { showAlertDialog } from "@/stores/dialogStore";
import { SemanticBadge } from "@/components/SemanticBadge";
import {
  AnimatedCheckBounce,
  AnimatedProgressBar,
  AnimatedSkeletonBlock,
  AnimatedStatusBanner,
  SpinningIcon,
} from "@/components/MotionPrimitives";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import {
  prefetchAssignmentDetail,
  type AnalysisStatus,
  type AssignmentDetail,
} from "@/services/assignmentCache";
import { queryKeys } from "@/services/queryKeys";
import { apiClient } from "../../src/services/apiClient";
import { useCoalescedMutation } from "../../src/hooks/useCoalescedMutation";
import { cleanAiText, formatAiRecommendation } from "@/utils/aiTextFormat";

interface SubjectBrief {
  id: number;
  name: string;
  color: string;
}

interface WorkspaceAssignment {
  id: number;
  title: string;
  due_at: string | null;
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: SubjectBrief | null;
  subtask_count: number;
  completed_subtask_count: number;
}

interface WorkspaceSummaryItem {
  id: number;
  assignment: WorkspaceAssignment;
  summary: string;
  requirements: string[];
  deadlines?: string[];
  suggested_subtasks: string[];
  adopted_titles: string[];
  complexity: "Light" | "Moderate" | "High";
  estimated_minutes: number;
  study_tip: string;
  model: string;
  status?: AnalysisStatus;
  error_message?: string;
  user_rating: "UP" | "DOWN" | null;
  created_at: string;
}

interface WorkspaceInsights {
  analyzed_count: number;
  pending_analysis_count: number;
  total_suggested_subtasks: number;
  estimated_total_minutes: number;
  complexity_level: "Light" | "Balanced" | "Heavy";
  study_recommendation: string;
}

interface AssistantWorkspaceResponse {
  workspace_insights: WorkspaceInsights;
  summaries: WorkspaceSummaryItem[];
  unanalyzed_assignments: WorkspaceAssignment[];
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

const WorkspaceSummaryCard = React.memo(function WorkspaceSummaryCard({
  item,
  isDark,
  isRecent,
  adoptingKey,
  isRetrying,
  onOpenAssignment,
  onPrefetchAssignment,
  onAdoptSubtask,
  onRateSummary,
  onRetryAnalyze,
}: {
  item: WorkspaceSummaryItem;
  isDark: boolean;
  isRecent: boolean;
  adoptingKey: string | null;
  isRetrying: boolean;
  onOpenAssignment: (id: number) => void;
  onPrefetchAssignment: (id: number) => void;
  onAdoptSubtask: (assignmentId: number, title: string) => void;
  onRateSummary: (summaryId: number, rating: "UP" | "DOWN") => void;
  onRetryAnalyze: (assignmentId: number) => void;
}) {
  const adoptedSet = useMemo(
    () => new Set(item.adopted_titles.map((t) => t.trim().toLowerCase())),
    [item.adopted_titles]
  );
  const subjectColor = item.assignment.subject?.color || "#3b82f6";
  const isQueuedOrAnalyzing =
    item.status === "QUEUED" || item.status === "ANALYZING";
  const isFailed = item.status === "FAILED";

  return (
    <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4">
      <View className="flex-row items-center justify-between gap-2 mb-2.5">
        <View className="flex-1 flex-row items-center gap-2">
          {item.assignment.subject ? (
            <SemanticBadge
              label={item.assignment.subject.name}
              dotColor={subjectColor}
              variant="inline"
              truncate
            />
          ) : (
            <SemanticBadge label="General" variant="inline" />
          )}
          {isRecent && (
            <SemanticBadge
              label="Just Analyzed"
              tone="success"
              icon={<Sparkles size={11} color="#10b981" />}
            />
          )}
        </View>

        <SemanticBadge
          label={item.assignment.status.label}
          tone={
            item.assignment.status.code === "COMPLETED"
              ? "success"
              : item.assignment.status.code === "IN_PROGRESS"
              ? "info"
              : "neutral"
          }
          className="flex-shrink-0"
        />
      </View>

      <PressableScale
        onPress={() => onOpenAssignment(item.assignment.id)}
        onPressIn={() => onPrefetchAssignment(item.assignment.id)}
        className="flex-row items-center justify-between min-h-[48px] mb-1.5"
      >
        <Text
          className="text-[16px] font-bold text-[#090d16] dark:text-[#f8fafc] flex-1 mr-2 leading-[22px]"
          numberOfLines={2}
        >
          {item.assignment.title}
        </Text>
        <View className="w-7 h-7 rounded-[8px] bg-slate-100 dark:bg-slate-800 items-center justify-center">
          <ChevronRight size={15} color={isDark ? "#94a3b8" : "#64748b"} />
        </View>
      </PressableScale>

      <Text className="text-[13px] text-slate-600 dark:text-slate-300 leading-5 mb-3">
        {isQueuedOrAnalyzing && !item.summary
          ? "Generating AI study breakdown..."
          : cleanAiText(item.summary)}
      </Text>

      {isQueuedOrAnalyzing && (
        <View className="bg-blue-50 dark:bg-blue-950/50 rounded-[12px] px-3.5 py-2.5 flex-row items-center gap-2.5 mb-3">
          <SpinningIcon spinning>
            <RotateCw size={14} color={isDark ? "#60a5fa" : "#2563eb"} />
          </SpinningIcon>
          <SemanticBadge
            label={item.status === "ANALYZING" ? "Analyzing..." : "Queued"}
            tone="info"
          />
        </View>
      )}

      {isFailed && (
        <View className="bg-rose-50 dark:bg-rose-950/50 rounded-[12px] p-3.5 mb-3 flex-row items-center justify-between gap-2.5">
          <View className="flex-1">
            <SemanticBadge label="Analysis Failed" tone="danger" className="mb-1" />
            <Text className="text-xs text-rose-700 dark:text-rose-200 leading-4">
              {item.error_message || "Could not generate AI breakdown."}
            </Text>
          </View>
          <PressableScale
            haptic="light"
            onPress={() => onRetryAnalyze(item.assignment.id)}
            disabled={isRetrying}
            className="bg-rose-600 px-3.5 min-h-[48px] rounded-[12px] flex-row items-center justify-center"
          >
            {isRetrying ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text className="text-xs font-semibold text-white">Retry</Text>
            )}
          </PressableScale>
        </View>
      )}

      {item.deadlines && item.deadlines.length > 0 && (
        <View className="flex-row flex-wrap gap-1.5 mb-3">
          {item.deadlines.map((dl, dlIdx) => (
            <SemanticBadge
              key={dlIdx}
              label={`Date hint: ${dl}`}
              tone="warning"
              mono
            />
          ))}
        </View>
      )}

      <View className="flex-row items-center flex-wrap gap-2 mb-3">
        <SemanticBadge
          label={`~${formatDuration(item.estimated_minutes)}`}
          icon={<Clock size={11} color={isDark ? "#94a3b8" : "#64748b"} />}
          mono
        />

        <SemanticBadge
          label={item.complexity}
          tone={
            item.complexity === "High"
              ? "danger"
              : item.complexity === "Moderate"
              ? "warning"
              : "success"
          }
        />

        <SemanticBadge
          label={`${item.assignment.completed_subtask_count}/${item.assignment.subtask_count} subtasks done`}
          mono
        />
      </View>

      {Boolean(item.study_tip) && (
        <View className="bg-slate-50 dark:bg-slate-800/70 rounded-[12px] px-3.5 py-2.5 mb-3 flex-row items-start gap-2">
          <View className="mt-0.5">
            <Lightbulb size={13} color={isDark ? "#60a5fa" : "#2563eb"} />
          </View>
          <Text className="text-xs font-medium text-slate-700 dark:text-slate-200 flex-1 leading-4">
            {cleanAiText(item.study_tip)}
          </Text>
        </View>
      )}

      {item.suggested_subtasks.length > 0 && (
        <View className="pt-2">
          <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
            AI Study Suggestions
          </Text>

          <View className="gap-2">
            {item.suggested_subtasks.map((suggestion, idx) => {
              const rowKey = `${item.assignment.id}:${suggestion.trim().toLowerCase()}`;
              const isAdopted = adoptedSet.has(suggestion.toLowerCase().trim());
              const isAdopting = adoptingKey === rowKey;

              return (
                <View
                  key={idx}
                  className="bg-slate-50 dark:bg-slate-800/60 rounded-[12px] px-3.5 py-2 flex-row items-center justify-between gap-2.5 min-h-[48px]"
                >
                  <Text
                    className="text-xs text-slate-700 dark:text-slate-200 flex-1 leading-4"
                    numberOfLines={2}
                  >
                    {cleanAiText(suggestion)}
                  </Text>

                  {isAdopted ? (
                    <AnimatedCheckBounce checked={isAdopted}>
                      <SemanticBadge
                        label="Added"
                        tone="success"
                        icon={<CheckCircle2 size={11} color="#10b981" />}
                      />
                    </AnimatedCheckBounce>
                  ) : (
                    <PressableScale
                      haptic="light"
                      disabled={isAdopting}
                      onPress={() => onAdoptSubtask(item.assignment.id, suggestion)}
                      className="bg-blue-600 px-3.5 min-h-[48px] rounded-[8px] flex-row items-center justify-center"
                    >
                      {isAdopting ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <>
                          <Plus size={12} color="#ffffff" />
                          <Text className="text-xs font-semibold text-white ml-1">
                            Adopt
                          </Text>
                        </>
                      )}
                    </PressableScale>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      )}

      <View className="flex-row items-center justify-between pt-3.5 mt-2">
        <Text className="text-[11px] text-slate-400 dark:text-slate-500">
          Was this breakdown helpful?
        </Text>
        <View className="flex-row items-center gap-2">
          <PressableScale
            haptic="selection"
            onPress={() => onRateSummary(item.id, "UP")}
            accessibilityLabel="Mark AI summary helpful"
            className={`min-w-[48px] min-h-[48px] px-3 rounded-[8px] flex-row items-center justify-center ${
              item.user_rating === "UP"
                ? "bg-emerald-50 dark:bg-emerald-950/60"
                : "bg-slate-100 dark:bg-slate-800"
            }`}
          >
            <ThumbsUp
              size={15}
              color={item.user_rating === "UP" ? "#16a34a" : "#94a3b8"}
            />
          </PressableScale>

          <PressableScale
            haptic="selection"
            onPress={() => onRateSummary(item.id, "DOWN")}
            accessibilityLabel="Mark AI summary not helpful"
            className={`min-w-[48px] min-h-[48px] px-3 rounded-[8px] flex-row items-center justify-center ${
              item.user_rating === "DOWN"
                ? "bg-rose-50 dark:bg-rose-950/60"
                : "bg-slate-100 dark:bg-slate-800"
            }`}
          >
            <ThumbsDown
              size={15}
              color={item.user_rating === "DOWN" ? "#e11d48" : "#94a3b8"}
            />
          </PressableScale>
        </View>
      </View>
    </View>
  );
});

export default function AiAssistantWorkspaceScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isDark = useResolvedDark();

  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [adoptingKey, setAdoptingKey] = useState<string | null>(null);
  const adoptingKeyRef = useRef<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [recentlyAnalyzedId, setRecentlyAnalyzedId] = useState<number | null>(null);

  useEffect(() => {
    if (!feedbackToast) return;
    const timer = setTimeout(() => setFeedbackToast(null), 5000);
    return () => clearTimeout(timer);
  }, [feedbackToast]);

  useEffect(() => {
    if (recentlyAnalyzedId === null) return;
    const timer = setTimeout(() => setRecentlyAnalyzedId(null), 6000);
    return () => clearTimeout(timer);
  }, [recentlyAnalyzedId]);

  const {
    data: workspace,
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useQuery<AssistantWorkspaceResponse>({
    queryKey: queryKeys.aiWorkspace,
    queryFn: async () => {
      const res = await apiClient.get("/assistant/");
      return res.data;
    },
    refetchInterval: (query) => {
      const hasPending = query.state.data?.summaries?.some(
        (s) => s.status === "QUEUED" || s.status === "ANALYZING"
      );
      return hasPending ? 3000 : false;
    },
  });

  const analyzeAllMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post("/assistant/analyze-all/", undefined, {
        timeout: 30000,
      });
      return res.data as {
        queued_count?: number;
        analyzed_count: number;
        status?: string;
        message: string;
      };
    },
    onSuccess: async (report) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
      queryClient.invalidateQueries({ queryKey: queryKeys.assignments.all });
      setSelectedSubjectId(null);
      setFeedbackToast(
        report.message || `Analyzed ${report.analyzed_count} assignment(s).`
      );
    },
    onError: () => {
      showAlertDialog("Analysis Failed", "Could not analyze pending assignments.");
    },
  });

  const analyzeOneMutation = useMutation({
    mutationFn: async (assignmentId: number) => {
      setAnalyzingId(assignmentId);
      const res = await apiClient.post<WorkspaceSummaryItem>(
        `/assistant/analyze/${assignmentId}/`,
        undefined,
        { timeout: 30000 }
      );
      return res.data;
    },
    onSuccess: (createdSummary, assignmentId) => {
      if (createdSummary?.id) {
        const isStillPending =
          createdSummary.status === "QUEUED" || createdSummary.status === "ANALYZING";

        queryClient.setQueryData<AssistantWorkspaceResponse>(
          queryKeys.aiWorkspace,
          (prev) => {
            if (!prev) return prev;
            const remainingUnanalyzed = prev.unanalyzed_assignments.filter(
              (a) => a.id !== assignmentId
            );
            const filteredSummaries = prev.summaries.filter(
              (s) => s.id !== createdSummary.id
            );
            return {
              workspace_insights: {
                ...prev.workspace_insights,
                analyzed_count: isStillPending
                  ? prev.workspace_insights.analyzed_count
                  : prev.workspace_insights.analyzed_count + 1,
                pending_analysis_count: remainingUnanalyzed.length,
                estimated_total_minutes: isStillPending
                  ? prev.workspace_insights.estimated_total_minutes
                  : prev.workspace_insights.estimated_total_minutes +
                    (createdSummary.estimated_minutes || 0),
                total_suggested_subtasks: isStillPending
                  ? prev.workspace_insights.total_suggested_subtasks
                  : prev.workspace_insights.total_suggested_subtasks +
                    (createdSummary.suggested_subtasks?.length || 0),
              },
              summaries: [createdSummary, ...filteredSummaries],
              unanalyzed_assignments: remainingUnanalyzed,
            };
          }
        );
        queryClient.setQueryData<AssignmentDetail>(
          queryKeys.assignments.detail(assignmentId),
          (current) =>
            current
              ? {
                  ...current,
                  ai_summary: {
                    id: createdSummary.id,
                    summary: createdSummary.summary,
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
        if (!isStillPending) {
          setRecentlyAnalyzedId(createdSummary.id);
        }
        setFeedbackToast(
          isStillPending
            ? `AI breakdown queued for "${createdSummary.assignment?.title || "assignment"}".`
            : `AI breakdown ready for "${createdSummary.assignment?.title || "assignment"}".`
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
      }

      if (
        selectedSubjectId !== null &&
        createdSummary?.assignment?.subject?.id !== selectedSubjectId
      ) {
        setSelectedSubjectId(null);
      }
    },
    onError: () => {
      showAlertDialog("Analysis Failed", "Could not generate AI breakdown.");
    },
    onSettled: () => setAnalyzingId(null),
  });

  const adoptSubtaskMutation = useMutation({
    mutationFn: async ({
      assignmentId,
      title,
    }: {
      assignmentId: number;
      title: string;
    }) => {
      await apiClient.post(`/assignments/${assignmentId}/adopt-subtask/`, { title });
    },
    onMutate: async ({ assignmentId, title }) => {
      const normalized = title.trim().toLowerCase();
      setAdoptingKey(`${assignmentId}:${normalized}`);
      await queryClient.cancelQueries({ queryKey: queryKeys.aiWorkspace });
      const previous = queryClient.getQueryData<AssistantWorkspaceResponse>(
        queryKeys.aiWorkspace
      );
      if (previous) {
        queryClient.setQueryData<AssistantWorkspaceResponse>(
          queryKeys.aiWorkspace,
          {
            ...previous,
            summaries: previous.summaries.map((s) => {
              if (s.assignment.id !== assignmentId) return s;
              const alreadyAdopted = s.adopted_titles.some(
                (t) => t.trim().toLowerCase() === normalized
              );
              return {
                ...s,
                adopted_titles: alreadyAdopted
                  ? s.adopted_titles
                  : [...s.adopted_titles, normalized],
                assignment: {
                  ...s.assignment,
                  subtask_count: alreadyAdopted
                    ? s.assignment.subtask_count
                    : s.assignment.subtask_count + 1,
                },
              };
            }),
          }
        );
      }
      setFeedbackToast(`Added "${title}" to your checklist.`);
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.aiWorkspace, context.previous);
      }
      setFeedbackToast(null);
      showAlertDialog("Adoption Failed", "Could not adopt suggested subtask.");
    },
    onSettled: (_data, _err, vars) => {
      adoptingKeyRef.current = null;
      setAdoptingKey(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.aiWorkspace });
      queryClient.invalidateQueries({ queryKey: queryKeys.assignments.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.assignments.detail(vars.assignmentId),
      });
    },
  });

  const feedbackCoalesced = useCoalescedMutation<
    AssistantWorkspaceResponse,
    Record<number, "UP" | "DOWN">,
    void
  >({
    queryKey: queryKeys.aiWorkspace,
    mutationKey: ["ai-workspace-feedback"],
    debounceMs: 350,
    mutationFn: async (ratingsMap, signal) => {
      await Promise.all(
        Object.entries(ratingsMap).map(([summaryId, rating]) =>
          apiClient.post(
            `/assistant/summaries/${summaryId}/feedback/`,
            { rating },
            { signal }
          )
        )
      );
    },
    applyOptimistic: (current, ratingsMap) => ({
      ...current,
      summaries: current.summaries.map((s) =>
        ratingsMap[s.id] ? { ...s, user_rating: ratingsMap[s.id] } : s
      ),
    }),
    isNoOp: (confirmed, next) =>
      confirmed.summaries.every(
        (s, idx) => s.user_rating === next.summaries[idx]?.user_rating
      ),
    onSuccess: () => {
      setFeedbackToast("Feedback saved. Thank you!");
    },
    onError: () => {
      setFeedbackToast(null);
      showAlertDialog("Feedback Failed", "Could not save your rating.");
    },
  });

  const summaries = workspace?.summaries;

  const uniqueSubjects = useMemo(() => {
    const map = new Map<number, SubjectBrief>();
    summaries?.forEach((s) => {
      if (s.assignment.subject) {
        map.set(s.assignment.subject.id, s.assignment.subject);
      }
    });
    return Array.from(map.values());
  }, [summaries]);

  const filteredSummaries = useMemo(() => {
    if (!summaries) return [];
    if (selectedSubjectId === null) return summaries;
    return summaries.filter(
      (s) => s.assignment.subject?.id === selectedSubjectId
    );
  }, [summaries, selectedSubjectId]);

  const handleOpenAssignment = useCallback(
    (id: number) => {
      router.push(`/assignment/${id}`);
    },
    [router]
  );

  const handlePrefetchAssignment = useCallback(
    (id: number) => {
      prefetchAssignmentDetail(queryClient, id);
    },
    [queryClient]
  );

  const handleAdoptSubtask = useCallback(
    (assignmentId: number, title: string) => {
      const key = `${assignmentId}:${title.trim().toLowerCase()}`;
      if (adoptingKeyRef.current === key) return;
      adoptingKeyRef.current = key;
      setAdoptingKey(key);
      adoptSubtaskMutation.mutate({ assignmentId, title });
    },
    [adoptSubtaskMutation]
  );

  const handleRetryAnalyze = useCallback(
    (assignmentId: number) => {
      if (analyzeOneMutation.isPending) return;
      analyzeOneMutation.mutate(assignmentId);
    },
    [analyzeOneMutation]
  );

  const handleRateSummary = useCallback(
    (summaryId: number, rating: "UP" | "DOWN") => {
      feedbackCoalesced.trigger({ [summaryId]: rating });
    },
    [feedbackCoalesced]
  );

  const insights = workspace?.workspace_insights;
  const unanalyzed = useMemo(
    () => workspace?.unanalyzed_assignments ?? [],
    [workspace?.unanalyzed_assignments]
  );

  const totalActiveCount =
    (insights?.analyzed_count ?? 0) + (insights?.pending_analysis_count ?? 0);
  const analysisProgress =
    totalActiveCount > 0 ? (insights?.analyzed_count ?? 0) / totalActiveCount : 0;

  const listHeader = useMemo(
    () => (
      <>
        <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-5">
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center flex-1 mr-2">
              <View className="w-10 h-10 rounded-[12px] bg-blue-50 dark:bg-blue-950/60 justify-center items-center mr-3">
                <Brain size={20} color={isDark ? "#60a5fa" : "#2563eb"} />
              </View>
              <View className="flex-1">
                <Text className="text-[16px] font-bold text-[#090d16] dark:text-[#f8fafc]">
                  Workload & Study Advisor
                </Text>
                <Text className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cross-course AI breakdown
                </Text>
              </View>
            </View>

            {insights && (
              <SemanticBadge
                label={insights.complexity_level}
                tone={
                  insights.complexity_level === "Heavy"
                    ? "danger"
                    : insights.complexity_level === "Balanced"
                    ? "warning"
                    : "success"
                }
              />
            )}
          </View>

          <View className="flex-row gap-2 mb-3.5">
            <View className="flex-1 bg-slate-100 dark:bg-slate-800 px-3 py-3 rounded-[12px]">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500"
              >
                Est. Study
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                className="text-[20px] font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5"
              >
                {formatDuration(insights?.estimated_total_minutes ?? 0)}
              </Text>
            </View>
            <View className="flex-1 bg-slate-100 dark:bg-slate-800 px-3 py-3 rounded-[12px]">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500"
              >
                Analyzed
              </Text>
              <Text
                numberOfLines={1}
                className="text-[20px] font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5"
              >
                {insights?.analyzed_count ?? 0}
              </Text>
            </View>
            <View className="flex-1 bg-slate-100 dark:bg-slate-800 px-3 py-3 rounded-[12px]">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500"
              >
                Pending AI
              </Text>
              <Text
                numberOfLines={1}
                className="text-[20px] font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5"
              >
                {insights?.pending_analysis_count ?? 0}
              </Text>
            </View>
          </View>

          {totalActiveCount > 0 && (
            <View className="mb-3.5">
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Breakdown coverage
                </Text>
                <Text className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {insights?.analyzed_count ?? 0}/{totalActiveCount}
                </Text>
              </View>
              <AnimatedProgressBar
                progress={analysisProgress}
                completed={analysisProgress >= 1}
              />
            </View>
          )}

          <View className="bg-blue-50 dark:bg-blue-950/50 rounded-[12px] p-3.5 flex-row items-start gap-2.5">
            <View className="mt-0.5">
              <Sparkles size={14} color={isDark ? "#60a5fa" : "#2563eb"} />
            </View>
            <View className="flex-1 gap-1.5">
              <Text className="text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                Study Focus
              </Text>
              {formatAiRecommendation(insights?.study_recommendation).map(
                (line, idx) => (
                  <Text
                    key={idx}
                    className="text-xs text-slate-700 dark:text-slate-200 leading-5"
                  >
                    {line}
                  </Text>
                )
              )}
            </View>
          </View>

          <Text className="text-[11px] text-slate-400 dark:text-slate-500 mt-3 leading-4">
            AI Disclaimer: Summaries and subtask suggestions are assistive study aids and do not replace official professor instructions or Teams deadlines.
          </Text>

          {unanalyzed.length > 0 && (
            <PressableScale
              haptic="light"
              onPress={() => analyzeAllMutation.mutate()}
              disabled={analyzeAllMutation.isPending}
              containerClassName="mt-3.5"
              className="w-full bg-blue-600 min-h-[48px] py-3 rounded-[12px] flex-row items-center justify-center"
            >
              {analyzeAllMutation.isPending ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Sparkles size={16} color="#ffffff" />
                  <Text className="text-white font-semibold text-sm ml-2">
                    Analyze All Active ({unanalyzed.length})
                  </Text>
                </>
              )}
            </PressableScale>
          )}
        </View>

        {unanalyzed.length > 0 && (
          <View className="mb-6">
            <View className="flex-row items-center mb-2.5">
              <Zap size={15} color={isDark ? "#fbbf24" : "#d97706"} />
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
                Ready for AI Breakdown ({unanalyzed.length})
              </Text>
            </View>

            <FlashList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={unanalyzed}
              keyExtractor={(item) => String(item.id)}
              renderItem={({ item }) => {
                const isBusy = analyzingId === item.id;
                return (
                  <View className="w-60 bg-white dark:bg-slate-900 rounded-[16px] p-3.5 mr-3 justify-between">
                    <View>
                      {item.subject && (
                        <Text
                          className="text-[11px] font-bold mb-1"
                          style={{ color: item.subject.color || "#3b82f6" }}
                          numberOfLines={1}
                        >
                          {item.subject.name}
                        </Text>
                      )}
                      <Text
                        className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc] mb-3"
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                    </View>

                    <PressableScale
                      haptic="light"
                      onPress={() => analyzeOneMutation.mutate(item.id)}
                      disabled={isBusy}
                      className="bg-blue-50 dark:bg-blue-950/60 min-h-[48px] rounded-[12px] flex-row items-center justify-center"
                    >
                      {isBusy ? (
                        <ActivityIndicator
                          size="small"
                          color={isDark ? "#93c5fd" : "#2563eb"}
                        />
                      ) : (
                        <>
                          <Sparkles
                            size={14}
                            color={isDark ? "#93c5fd" : "#2563eb"}
                          />
                          <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 ml-1.5">
                            Analyze
                          </Text>
                        </>
                      )}
                    </PressableScale>
                  </View>
                );
              }}
            />
          </View>
        )}

        {uniqueSubjects.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mb-4"
          >
            <PressableScale
              haptic="selection"
              onPress={() => setSelectedSubjectId(null)}
              containerClassName="mr-2"
              className={`px-3.5 min-h-[48px] rounded-[8px] justify-center ${
                selectedSubjectId === null
                  ? "bg-blue-600"
                  : "bg-white dark:bg-slate-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selectedSubjectId === null
                    ? "text-white"
                    : "text-slate-700 dark:text-slate-300"
                }`}
              >
                All Courses
              </Text>
            </PressableScale>

            {uniqueSubjects.map((sub) => {
              const isSelected = selectedSubjectId === sub.id;
              return (
                <PressableScale
                  key={sub.id}
                  haptic="selection"
                  onPress={() =>
                    setSelectedSubjectId(isSelected ? null : sub.id)
                  }
                  containerClassName="mr-2"
                  className={`px-3.5 min-h-[48px] rounded-[8px] flex-row items-center ${
                    isSelected
                      ? "bg-blue-600"
                      : "bg-white dark:bg-slate-900"
                  }`}
                >
                  <View
                    className="w-2 h-2 rounded-full mr-1.5"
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
          </ScrollView>
        )}
      </>
    ),
    [
      analysisProgress,
      analyzeAllMutation,
      analyzeOneMutation,
      analyzingId,
      insights,
      isDark,
      selectedSubjectId,
      totalActiveCount,
      unanalyzed,
      uniqueSubjects,
    ]
  );

  const renderItem = useCallback(
    ({ item }: { item: WorkspaceSummaryItem }) => (
      <WorkspaceSummaryCard
        item={item}
        isDark={isDark}
        isRecent={recentlyAnalyzedId === item.id}
        adoptingKey={adoptingKey}
        isRetrying={analyzingId === item.assignment.id}
        onOpenAssignment={handleOpenAssignment}
        onPrefetchAssignment={handlePrefetchAssignment}
        onAdoptSubtask={handleAdoptSubtask}
        onRateSummary={handleRateSummary}
        onRetryAnalyze={handleRetryAnalyze}
      />
    ),
    [
      adoptingKey,
      analyzingId,
      handleAdoptSubtask,
      handleOpenAssignment,
      handlePrefetchAssignment,
      handleRateSummary,
      handleRetryAnalyze,
      isDark,
      recentlyAnalyzedId,
    ]
  );

  const keyExtractor = useCallback(
    (item: WorkspaceSummaryItem) => String(item.id),
    []
  );

  if (isLoading) {
    return (
      <SafeAreaView
        edges={["left", "right"]}
        className="flex-1 bg-slate-100 dark:bg-[#090d16] px-4 pt-3"
      >
        <AnimatedSkeletonBlock className="h-56 w-full mb-5" />
        <View className="flex-row gap-3 mb-5">
          <AnimatedSkeletonBlock className="h-28 w-56" />
          <AnimatedSkeletonBlock className="h-28 w-56" />
        </View>
        <AnimatedSkeletonBlock className="h-52 w-full mb-4" />
        <AnimatedSkeletonBlock className="h-44 w-full" />
      </SafeAreaView>
    );
  }

  if (isError && !workspace) {
    return (
      <SafeAreaView
        edges={["left", "right"]}
        className="flex-1 bg-slate-100 dark:bg-[#090d16] px-4 justify-center"
      >
        <View className="bg-white dark:bg-slate-900 rounded-[16px] p-6 items-center">
          <View className="w-12 h-12 rounded-[12px] bg-rose-50 dark:bg-rose-950/60 items-center justify-center mb-3">
            <AlertCircle size={22} color="#e11d48" />
          </View>
          <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] text-center">
            Could Not Load AI Workspace
          </Text>
          <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1.5 mb-4 leading-5">
            Check your connection and try refreshing your study breakdowns.
          </Text>
          <PressableScale
            haptic="light"
            onPress={() => refetch()}
            className="bg-blue-600 px-5 min-h-[48px] rounded-[12px] flex-row items-center justify-center"
          >
            <RotateCw size={15} color="#ffffff" />
            <Text className="text-sm font-semibold text-white ml-2">
              Try Again
            </Text>
          </PressableScale>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      {feedbackToast && (
        <AnimatedStatusBanner
          transitionKey={feedbackToast}
          className="mx-4 mt-3 mb-1 flex-row items-center justify-between bg-emerald-50 dark:bg-emerald-950/80 p-3.5 rounded-[12px]"
        >
          <View className="flex-row items-center flex-1 mr-2">
            <CheckCircle2 size={18} color="#16a34a" />
            <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 ml-2.5 flex-1 leading-4">
              {feedbackToast}
            </Text>
          </View>
          <PressableScale
            haptic="selection"
            onPress={() => setFeedbackToast(null)}
            accessibilityLabel="Dismiss notification"
            className="min-w-[48px] min-h-[48px] items-center justify-center"
          >
            <X size={15} color="#16a34a" />
          </PressableScale>
        </AnimatedStatusBanner>
      )}

      <FlashList
        data={filteredSummaries}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
            }}
          />
        }
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-8 items-center">
            <View className="w-12 h-12 rounded-[12px] bg-blue-50 dark:bg-blue-950/60 items-center justify-center mb-3">
              <Sparkles size={24} color={isDark ? "#60a5fa" : "#2563eb"} />
            </View>
            <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] text-center">
              No AI Breakdowns Yet
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1.5 leading-5">
              Analyze an assignment above or open any assignment detail screen to generate AI study suggestions.
            </Text>
          </View>
        }
        renderItem={renderItem}
      />
    </SafeAreaView>
  );
}
