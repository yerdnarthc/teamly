import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import { useColorScheme } from "nativewind";
import {
  BookOpen,
  CheckCircle,
  Clock,
  Plus,
  RefreshCw,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { PressableScale } from "../../src/components/PressableScale";
import { apiClient } from "../../src/services/apiClient";
import { useAssignmentFilterStore } from "../../src/stores/assignmentFilterStore";
import { useLoadingOverlayStore } from "../../src/stores/loadingOverlayStore";
import { useThemeStore } from "../../src/stores/themeStore";
import { STATUS_LABELS, PRIORITY_LABELS } from "../../src/constants/assignmentLabels";
import {
  getNextPageNumber,
  PaginatedResponse,
} from "../../src/types/pagination";

export interface AssignmentListItem {
  id: number;
  title: string;
  due_at: string | null;
  source: string;
  status: { id: number; code: string; label: string };
  priority: { id: number; code: string; rank: number };
  subject: { id: number; name: string; color: string; teams_group_id: string } | null;
  subtask_count: number;
  completed_subtask_count: number;
}

interface SyncReport {
  created_count: number;
  updated_count: number;
  unchanged_count: number;
  events_emitted: number;
  message: string;
}

interface SubjectOption {
  id: number;
  name: string;
  color: string;
}

const SORT_LABELS: Record<string, string> = {
  due_desc: "Due Latest",
  priority: "Priority",
  subject: "Subject",
  status: "Status",
};

function getErrorDetail(err: unknown): string {
  if (
    typeof err === "object" &&
    err !== null &&
    "response" in err &&
    typeof (err as { response?: { data?: { detail?: unknown } } }).response?.data
      ?.detail === "string"
  ) {
    return (err as { response: { data: { detail: string } } }).response.data.detail;
  }
  return "Could not retrieve Teams assignments.";
}

export default function AssignmentsFeedScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const [syncToast, setSyncToast] = useState<string | null>(null);
  const {
    searchQuery,
    statusCode,
    priorityCode,
    subjectId,
    sortBy,
    setSearchQuery,
    setFilters,
    resetAll,
  } = useAssignmentFilterStore();

  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const activeFilterCount =
    (statusCode ? 1 : 0) +
    (priorityCode ? 1 : 0) +
    (subjectId ? 1 : 0) +
    (sortBy !== "due_asc" ? 1 : 0);
  const hasAnyFilterOrSearch = activeFilterCount > 0 || debouncedSearch.length > 0;

  const { data: subjects } = useQuery<SubjectOption[]>({
    queryKey: ["subjects"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/subjects/");
      return res.data;
    },
  });

  const activeSubjectName = subjects?.find((s) => s.id === subjectId)?.name;

  const {
    data,
    isLoading,
    isRefetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery<PaginatedResponse<AssignmentListItem>>({
    queryKey: ["assignments", debouncedSearch, statusCode, priorityCode, subjectId, sortBy],
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      const params: Record<string, string | number> = {
        page: typeof pageParam === "number" ? pageParam : 1,
      };
      if (debouncedSearch) params.q = debouncedSearch;
      if (statusCode) params.status = statusCode;
      if (priorityCode) params.priority = priorityCode;
      if (subjectId) params.subject = subjectId;
      if (sortBy && sortBy !== "due_asc") params.sort = sortBy;

      const res = await apiClient.get<PaginatedResponse<AssignmentListItem>>(
        "/assignments/",
        { params, signal }
      );
      return res.data;
    },
    getNextPageParam: (lastPage, allPages) =>
      getNextPageNumber(lastPage.next, allPages.length),
  });

  const assignments = useMemo(
    () => data?.pages.flatMap((page) => page.results) ?? [],
    [data]
  );
  const totalCount = data?.pages[0]?.count ?? assignments.length;

  useEffect(() => {
    if (!isLoading) {
      const overlay = useLoadingOverlayStore.getState();
      overlay.markReady("sign-in");
      overlay.markReady("launch");
    }
  }, [isLoading]);

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<SyncReport>("/sync/teams/");
      return res.data;
    },
    onSuccess: (report) => {
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      queryClient.invalidateQueries({ queryKey: ["academic-terms"] });
      queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
      queryClient.invalidateQueries({ queryKey: ["sync-history"] });
      setSyncToast(report.message);
      setTimeout(() => setSyncToast(null), 5000);
    },
    onError: (err: unknown) => {
      Alert.alert("Sync Failed", getErrorDetail(err));
    },
  });

  const renderItem = ({ item }: { item: AssignmentListItem }) => {
    const isCompleted = item.status.code === "COMPLETED";
    const isHighOrUrgent =
      item.priority.code === "HIGH" || item.priority.code === "URGENT";
    const subjectColor = item.subject?.color || "#2563eb";

    return (
      <PressableScale
        onPress={() => router.push(`/assignment/${item.id}`)}
        containerClassName="mb-3"
        className="bg-white dark:bg-slate-900 p-4 rounded-[16px]"
      >
        <View className="flex-row justify-between items-center mb-2.5">
          <View className="flex-1 mr-2">
            {item.subject ? (
              <View
                className="px-2.5 py-1 rounded-[8px] flex-row items-center self-start max-w-full"
                style={{ backgroundColor: `${subjectColor}15` }}
              >
                <View
                  className="w-2 h-2 rounded-full mr-1.5 flex-shrink-0"
                  style={{ backgroundColor: subjectColor }}
                />
                <Text
                  className="text-xs font-semibold flex-shrink"
                  style={{ color: subjectColor }}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {item.subject.name}
                </Text>
              </View>
            ) : (
              <View className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-[8px] self-start">
                <Text className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                  General
                </Text>
              </View>
            )}
          </View>

          <View
            className={`px-2.5 py-1 rounded-[8px] flex-shrink-0 ${
              isCompleted
                ? "bg-emerald-50 dark:bg-emerald-950/60"
                : isHighOrUrgent
                ? "bg-rose-50 dark:bg-rose-950/60"
                : "bg-amber-50 dark:bg-amber-950/60"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                isCompleted
                  ? "text-emerald-700 dark:text-emerald-300"
                  : isHighOrUrgent
                  ? "text-rose-700 dark:text-rose-300"
                  : "text-amber-700 dark:text-amber-300"
              }`}
            >
              {item.status.label}
            </Text>
          </View>
        </View>

        <Text
          className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] mb-3"
          numberOfLines={2}
        >
          {item.title}
        </Text>

        <View className="flex-row items-center justify-between pt-2">
          <View className="flex-row items-center">
            <Clock size={14} color={isDark ? "#94a3b8" : "#64748b"} />
            <Text className="text-xs font-mono text-slate-500 dark:text-slate-400 ml-1.5">
              {item.due_at ? new Date(item.due_at).toLocaleDateString() : "No deadline"}
            </Text>
          </View>

          <View className="flex-row items-center">
            <CheckCircle size={14} color={isDark ? "#3b82f6" : "#2563eb"} />
            <Text className="text-xs font-mono text-slate-600 dark:text-slate-300 font-medium ml-1.5">
              {item.completed_subtask_count}/{item.subtask_count} subtasks
            </Text>
          </View>
        </View>
      </PressableScale>
    );
  };

  return (
    <View className="flex-1 bg-slate-100 dark:bg-[#090d16] px-4 pt-3">
      {/* Search & Filter Controls */}
      <View className="flex-row items-center gap-2.5 mb-3">
        <View className="flex-1 flex-row items-center bg-white dark:bg-slate-900 rounded-[12px] min-h-[48px] px-3.5">
          <Search size={16} color={isDark ? "#94a3b8" : "#64748b"} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search assignments or courses..."
            placeholderTextColor={isDark ? "#94a3b8" : "#64748b"}
            returnKeyType="search"
            className="flex-1 py-2.5 px-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery("")}
              accessibilityLabel="Clear search"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              className="min-w-[32px] min-h-[32px] justify-center items-center"
            >
              <X size={16} color={isDark ? "#94a3b8" : "#64748b"} />
            </TouchableOpacity>
          )}
        </View>

        <PressableScale
          onPress={() => router.push("/modal/filter")}
          accessibilityLabel="Open filters"
          className={`flex-row items-center justify-center min-h-[48px] min-w-[48px] px-3.5 rounded-[12px] ${
            activeFilterCount > 0
              ? "bg-blue-600"
              : "bg-white dark:bg-slate-900"
          }`}
        >
          <SlidersHorizontal
            size={18}
            color={activeFilterCount > 0 ? "#ffffff" : isDark ? "#f8fafc" : "#090d16"}
          />
          {activeFilterCount > 0 && (
            <View className="ml-1.5 px-1.5 py-0.5 rounded-[8px] bg-white/20">
              <Text className="text-[11px] font-mono font-bold text-white">
                {activeFilterCount}
              </Text>
            </View>
          )}
        </PressableScale>
      </View>

      {/* Active Filter Chips Strip */}
      {activeFilterCount > 0 && (
        <View className="flex-row flex-wrap items-center gap-2 mb-3">
          {statusCode && (
            <TouchableOpacity
              onPress={() =>
                setFilters({ statusCode: null, priorityCode, subjectId })
              }
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3 py-2 rounded-[8px] min-h-[36px]"
            >
              <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 mr-1.5">
                {STATUS_LABELS[statusCode] || statusCode}
              </Text>
              <X size={12} color={isDark ? "#93c5fd" : "#1d4ed8"} />
            </TouchableOpacity>
          )}

          {priorityCode && (
            <TouchableOpacity
              onPress={() =>
                setFilters({ statusCode, priorityCode: null, subjectId })
              }
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3 py-2 rounded-[8px] min-h-[36px]"
            >
              <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 mr-1.5">
                {PRIORITY_LABELS[priorityCode] || priorityCode} Priority
              </Text>
              <X size={12} color={isDark ? "#93c5fd" : "#1d4ed8"} />
            </TouchableOpacity>
          )}

          {subjectId && (
            <TouchableOpacity
              onPress={() =>
                setFilters({ statusCode, priorityCode, subjectId: null })
              }
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3 py-2 rounded-[8px] min-h-[36px]"
            >
              <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 mr-1.5">
                {activeSubjectName || "Course"}
              </Text>
              <X size={12} color={isDark ? "#93c5fd" : "#1d4ed8"} />
            </TouchableOpacity>
          )}

          {sortBy !== "due_asc" && (
            <TouchableOpacity
              onPress={() =>
                setFilters({ statusCode, priorityCode, subjectId, sortBy: "due_asc" })
              }
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3 py-2 rounded-[8px] min-h-[36px]"
            >
              <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 mr-1.5">
                Sort: {SORT_LABELS[sortBy] || sortBy}
              </Text>
              <X size={12} color={isDark ? "#93c5fd" : "#1d4ed8"} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={resetAll}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            className="px-2.5 py-2 min-h-[36px] justify-center"
          >
            <Text className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Clear all
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Top Action Bar with Courses & Sync from Teams Buttons */}
      <View className="flex-row items-center justify-between mb-3 px-1">
        <Text className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {totalCount} {hasAnyFilterOrSearch ? "Matching" : "Assignments"}
        </Text>

        <View className="flex-row items-center gap-2">
          <PressableScale
            onPress={() => router.push("/academic")}
            accessibilityLabel="View enrolled courses and terms"
            className="flex-row items-center bg-white dark:bg-slate-900 px-3.5 min-h-[48px] rounded-[12px]"
          >
            <BookOpen size={15} color={isDark ? "#cbd5e1" : "#475569"} />
            <Text className="text-xs font-semibold text-slate-700 dark:text-slate-200 ml-1.5">
              Courses
            </Text>
          </PressableScale>

          <PressableScale
            onPress={() => {
              if (!syncMutation.isPending) syncMutation.mutate();
            }}
            disabled={syncMutation.isPending}
            accessibilityLabel="Sync from Teams"
            className="flex-row items-center bg-blue-50 dark:bg-blue-950/60 px-3.5 min-h-[48px] rounded-[12px]"
          >
            {syncMutation.isPending ? (
              <ActivityIndicator size="small" color={isDark ? "#93c5fd" : "#2563eb"} />
            ) : (
              <RefreshCw size={15} color={isDark ? "#93c5fd" : "#2563eb"} />
            )}
            <Text className="text-xs font-semibold text-blue-700 dark:text-blue-300 ml-1.5">
              {syncMutation.isPending ? "Syncing..." : "Sync from Teams"}
            </Text>
          </PressableScale>
        </View>
      </View>

      {/* Sync Toast Feedback Banner */}
      {syncToast && (
        <View className="flex-row items-center bg-emerald-50 dark:bg-emerald-950/70 p-3.5 rounded-[12px] mb-3">
          <CheckCircle2 size={18} color="#16a34a" />
          <Text className="text-xs font-medium text-emerald-800 dark:text-emerald-200 ml-2 flex-1">
            {syncToast}
          </Text>
        </View>
      )}

      {/* Assignment List / Loading / Empty States */}
      {isLoading ? (
        <View className="flex-1 justify-center items-center pb-20">
          <ActivityIndicator size="large" color="#2563eb" />
          <Text className="text-slate-500 dark:text-slate-400 mt-3 text-sm">
            Loading assignments...
          </Text>
        </View>
      ) : assignments.length > 0 ? (
        <FlashList
          data={assignments}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            isFetchingNextPage ? (
              <View className="py-4 items-center">
                <ActivityIndicator size="small" color="#2563eb" />
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={isRefetching && !isFetchingNextPage}
              onRefresh={() => {
                refetch();
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: 96 }}
        />
      ) : hasAnyFilterOrSearch ? (
        <View className="flex-1 justify-center items-center px-6 pb-20">
          <Search size={44} color={isDark ? "#94a3b8" : "#64748b"} />
          <Text className="text-lg font-bold text-slate-700 dark:text-slate-300 mt-4 text-center">
            No matching assignments
          </Text>
          <Text className="text-sm text-slate-500 dark:text-slate-400 text-center mt-1 mb-5">
            Try adjusting your search keywords or active filters.
          </Text>
          <PressableScale
            onPress={resetAll}
            className="bg-blue-600 px-6 min-h-[48px] rounded-[12px] justify-center items-center"
          >
            <Text className="text-white font-semibold text-sm">Clear Filters</Text>
          </PressableScale>
        </View>
      ) : (
        <View className="flex-1 justify-center items-center px-6 pb-20">
          <BookOpen size={48} color={isDark ? "#94a3b8" : "#64748b"} />
          <Text className="text-lg font-bold text-slate-700 dark:text-slate-300 mt-4 text-center">
            No assignments yet
          </Text>
          <Text className="text-sm text-slate-500 dark:text-slate-400 text-center mt-1">
            Tap &ldquo;Sync from Teams&rdquo; above to retrieve your enrolled coursework.
          </Text>
        </View>
      )}

      {/* Floating Action Button for Manual Assignment Creation */}
      <PressableScale
        onPress={() => router.push("/assignment/new")}
        accessibilityLabel="Create new assignment"
        containerClassName="absolute bottom-8 right-6"
        className="w-14 h-14 rounded-[16px] bg-blue-600 justify-center items-center"
      >
        <Plus size={28} color="#ffffff" />
      </PressableScale>
    </View>
  );
}
