import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ListTodo,
} from "lucide-react-native";
import { PressableScale } from "@/components/PressableScale";
import { SemanticBadge } from "@/components/SemanticBadge";
import { AnimatedSkeletonBlock } from "@/components/MotionPrimitives";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import {
  prefetchAssignmentDetail,
  type AssignmentListItem,
} from "@/services/assignmentCache";
import { queryKeys } from "@/services/queryKeys";
import { apiClient } from "../../src/services/apiClient";
import { unwrapPaginatedResults } from "@/types/pagination";

interface WorkloadMetrics {
  total_count: number;
  completed_count: number;
  active_count: number;
  overdue_count: number;
}

interface DeadlineGroup {
  key: string;
  title: string;
  dotColor: string;
  data: AssignmentListItem[];
}

type UpcomingListRow =
  | { type: "header"; key: string; title: string; dotColor: string; count: number }
  | { type: "assignment"; key: string; item: AssignmentListItem };

function formatDueText(dueAtStr: string | null): {
  label: string;
  isOverdue: boolean;
  isUrgent: boolean;
} {
  if (!dueAtStr) return { label: "No due date", isOverdue: false, isUrgent: false };
  const now = new Date();
  const due = new Date(dueAtStr);
  const diffMs = due.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  const timeStr = due.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  if (diffMs < 0) {
    const overdueHours = Math.abs(diffHours);
    if (overdueHours < 24) {
      return { label: `${overdueHours}h overdue`, isOverdue: true, isUrgent: true };
    }
    const overdueDays = Math.abs(diffDays);
    return { label: `${overdueDays}d overdue`, isOverdue: true, isUrgent: true };
  }

  if (diffHours <= 12) {
    return { label: `In ${diffHours}h (${timeStr})`, isOverdue: false, isUrgent: true };
  }

  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (due.getTime() <= todayEnd.getTime()) {
    return { label: `Today · ${timeStr}`, isOverdue: false, isUrgent: true };
  }

  const tomorrowEnd = new Date(todayEnd.getTime() + 24 * 60 * 60 * 1000);
  if (due.getTime() <= tomorrowEnd.getTime()) {
    return { label: `Tomorrow · ${timeStr}`, isOverdue: false, isUrgent: false };
  }

  const monthDay = due.toLocaleDateString([], { month: "short", day: "numeric" });
  return { label: `${monthDay} · ${timeStr}`, isOverdue: false, isUrgent: false };
}

const UpcomingAssignmentCard = React.memo(function UpcomingAssignmentCard({
  item,
  onPress,
  onPressIn,
}: {
  item: AssignmentListItem;
  onPress: (id: number) => void;
  onPressIn: (id: number) => void;
}) {
  const dueInfo = formatDueText(item.due_at);
  const subjectColor = item.subject?.color || "#3b82f6";

  return (
    <PressableScale
      onPress={() => onPress(item.id)}
      onPressIn={() => onPressIn(item.id)}
      containerClassName="mb-3"
      className="bg-white dark:bg-slate-900 p-4 rounded-[16px]"
    >
      <View className="flex-row justify-between items-center mb-2.5">
        <View className="flex-1 mr-2">
          {item.subject ? (
            <SemanticBadge
              label={item.subject.name}
              dotColor={subjectColor}
              variant="inline"
              truncate
            />
          ) : (
            <SemanticBadge label="General" variant="inline" />
          )}
        </View>

        {item.priority.code === "HIGH" || item.priority.code === "URGENT" ? (
          <SemanticBadge
            label={item.priority.code === "URGENT" ? "Urgent" : "High"}
            tone="danger"
            className="flex-shrink-0"
          />
        ) : item.source === "TEAMS" ? (
          <SemanticBadge label="Teams" tone="info" className="flex-shrink-0" />
        ) : null}
      </View>

      <Text
        className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] mb-3"
        numberOfLines={2}
      >
        {item.title}
      </Text>

      <View className="flex-row items-center justify-between pt-2">
        <SemanticBadge
          label={dueInfo.label}
          tone={
            dueInfo.isOverdue
              ? "danger"
              : dueInfo.isUrgent
              ? "warning"
              : "neutral"
          }
          icon={
            dueInfo.isOverdue ? (
              <AlertCircle size={12} color="#e11d48" />
            ) : (
              <Clock
                size={12}
                color={dueInfo.isUrgent ? "#d97706" : "#64748b"}
              />
            )
          }
          mono
        />

        <View className="flex-row items-center ml-2">
          {item.subtask_count > 0 && (
            <SemanticBadge
              label={`${item.completed_subtask_count}/${item.subtask_count}`}
              icon={<ListTodo size={11} color="#64748b" />}
              mono
              className="mr-2"
            />
          )}
          <ChevronRight size={15} color="#94a3b8" />
        </View>
      </View>
    </PressableScale>
  );
});

export default function UpcomingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isDark = useResolvedDark();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  const { data: metrics, refetch: refetchMetrics } = useQuery<WorkloadMetrics>({
    queryKey: queryKeys.workloadMetrics,
    queryFn: async () => {
      const res = await apiClient.get("/assignments/metrics/");
      return res.data;
    },
  });

  const {
    data: assignments,
    isLoading,
    refetch: refetchUpcoming,
  } = useQuery<AssignmentListItem[]>({
    queryKey: queryKeys.assignments.upcoming,
    queryFn: async () => {
      const res = await apiClient.get("/assignments/", {
        params: { upcoming: "true", page_size: 100 },
      });
      return unwrapPaginatedResults<AssignmentListItem>(res.data);
    },
  });

  const handleRefresh = React.useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.all([refetchMetrics(), refetchUpcoming()]);
    } finally {
      setIsManualRefreshing(false);
    }
  }, [refetchMetrics, refetchUpcoming]);

  const handleOpenAssignment = React.useCallback(
    (id: number) => {
      router.push(`/assignment/${id}`);
    },
    [router]
  );

  const handlePrefetchAssignment = React.useCallback(
    (id: number) => {
      prefetchAssignmentDetail(queryClient, id);
    },
    [queryClient]
  );

  const rows = useMemo<UpcomingListRow[]>(() => {
    if (!assignments || assignments.length === 0) return [];

    const now = new Date();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const tomorrowEnd = new Date(todayEnd.getTime() + 24 * 60 * 60 * 1000);
    const weekEnd = new Date(todayEnd.getTime() + 7 * 24 * 60 * 60 * 1000);

    const overdueList: AssignmentListItem[] = [];
    const todayList: AssignmentListItem[] = [];
    const tomorrowList: AssignmentListItem[] = [];
    const thisWeekList: AssignmentListItem[] = [];
    const laterList: AssignmentListItem[] = [];

    for (const item of assignments) {
      if (!item.due_at) continue;
      const dueDate = new Date(item.due_at);
      const time = dueDate.getTime();

      if (time < now.getTime()) {
        overdueList.push(item);
      } else if (time <= todayEnd.getTime()) {
        todayList.push(item);
      } else if (time <= tomorrowEnd.getTime()) {
        tomorrowList.push(item);
      } else if (time <= weekEnd.getTime()) {
        thisWeekList.push(item);
      } else {
        laterList.push(item);
      }
    }

    const sections: DeadlineGroup[] = [];
    if (overdueList.length > 0) {
      sections.push({ key: "overdue", title: "Overdue", dotColor: "#e11d48", data: overdueList });
    }
    if (todayList.length > 0) {
      sections.push({ key: "today", title: "Due Today", dotColor: "#d97706", data: todayList });
    }
    if (tomorrowList.length > 0) {
      sections.push({ key: "tomorrow", title: "Due Tomorrow", dotColor: "#2563eb", data: tomorrowList });
    }
    if (thisWeekList.length > 0) {
      sections.push({ key: "this-week", title: "Later This Week", dotColor: "#6366f1", data: thisWeekList });
    }
    if (laterList.length > 0) {
      sections.push({ key: "later", title: "Upcoming Later", dotColor: "#64748b", data: laterList });
    }

    const flattened: UpcomingListRow[] = [];
    for (const section of sections) {
      flattened.push({
        type: "header",
        key: `hdr-${section.key}`,
        title: section.title,
        dotColor: section.dotColor,
        count: section.data.length,
      });
      for (const item of section.data) {
        flattened.push({
          type: "assignment",
          key: `asg-${item.id}`,
          item,
        });
      }
    }
    return flattened;
  }, [assignments]);

  const listHeader = useMemo(
    () => (
      <View className="pt-3 mb-5">
        <Text className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          Chronological milestones & approaching coursework
        </Text>
        <View className="flex-row gap-2.5">
          <View className="flex-1 bg-white dark:bg-slate-900 p-3.5 rounded-[16px]">
            <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Active
            </Text>
            <Text className="text-xl font-mono font-bold text-[#090d16] dark:text-[#f8fafc] mt-0.5">
              {metrics?.active_count ?? "-"}
            </Text>
          </View>

          <View
            className={`flex-1 p-3.5 rounded-[16px] ${
              (metrics?.overdue_count ?? 0) > 0
                ? "bg-rose-50 dark:bg-rose-950/40"
                : "bg-white dark:bg-slate-900"
            }`}
          >
            <Text
              className={`text-[10px] font-bold uppercase tracking-wider ${
                (metrics?.overdue_count ?? 0) > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-400"
              }`}
            >
              Overdue
            </Text>
            <Text
              className={`text-xl font-mono font-bold mt-0.5 ${
                (metrics?.overdue_count ?? 0) > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-[#090d16] dark:text-[#f8fafc]"
              }`}
            >
              {metrics?.overdue_count ?? 0}
            </Text>
          </View>

          <View className="flex-1 bg-white dark:bg-slate-900 p-3.5 rounded-[16px]">
            <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Completed
            </Text>
            <Text className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {metrics?.completed_count ?? "-"}
            </Text>
          </View>
        </View>
      </View>
    ),
    [metrics]
  );

  const renderRow = React.useCallback(
    ({ item: row }: { item: UpcomingListRow }) => {
      if (row.type === "header") {
        return (
          <View className="flex-row items-center mt-2 mb-2.5">
            <View
              className="w-2.5 h-2.5 rounded-full mr-2"
              style={{ backgroundColor: row.dotColor }}
            />
            <Text className="text-sm font-bold text-slate-800 dark:text-slate-200 flex-1">
              {row.title}
            </Text>
            <SemanticBadge label={String(row.count)} mono />
          </View>
        );
      }

      return (
        <UpcomingAssignmentCard
          item={row.item}
          onPress={handleOpenAssignment}
          onPressIn={handlePrefetchAssignment}
        />
      );
    },
    [handleOpenAssignment, handlePrefetchAssignment]
  );

  return (
    <SafeAreaView
      edges={["left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16] px-4"
    >
      {isLoading && !assignments ? (
        <View className="flex-1 pt-3">
          {listHeader}
          <AnimatedSkeletonBlock className="h-28 w-full mb-3" />
          <AnimatedSkeletonBlock className="h-28 w-full mb-3" />
          <AnimatedSkeletonBlock className="h-28 w-full" />
        </View>
      ) : (
        <FlashList
          data={rows}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.type}
          renderItem={renderRow}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View className="py-16 justify-center items-center px-6">
              <View className="w-16 h-16 rounded-[16px] bg-emerald-50 dark:bg-emerald-950/60 justify-center items-center mb-4">
                <CheckCircle2 size={36} color={isDark ? "#34d399" : "#059669"} />
              </View>
              <Text className="text-lg font-bold text-[#090d16] dark:text-[#f8fafc] text-center mb-1">
                All Caught Up!
              </Text>
              <Text className="text-sm text-slate-500 dark:text-slate-400 text-center max-w-xs leading-5">
                You have no active deadlines approaching. Excellent work staying ahead of your courses!
              </Text>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={isManualRefreshing}
              onRefresh={handleRefresh}
              tintColor="#2563eb"
            />
          }
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}
    </SafeAreaView>
  );
}
