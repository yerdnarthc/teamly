import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  View,
  Text,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import * as Haptics from "expo-haptics";
import { FlashList } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Clock,
  CheckCircle2,
  ChevronRight,
  Mail,
  Send,
  X,
} from "lucide-react-native";
import { PressableScale } from "@/components/PressableScale";
import { SemanticBadge, type SemanticTone } from "@/components/SemanticBadge";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import { showAlertDialog } from "@/stores/dialogStore";
import { prefetchAssignmentDetail } from "@/services/assignmentCache";
import { queryKeys } from "@/services/queryKeys";
import { apiClient } from "../../src/services/apiClient";

interface AssignmentBrief {
  id: number;
  title: string;
  due_at: string | null;
  subject_name: string | null;
  subject_color: string | null;
}

interface ReminderItem {
  id: number;
  remind_at: string;
  channel: "IN_APP" | "EMAIL" | string;
  is_sent: boolean;
  assignment: AssignmentBrief | null;
}

interface NotificationLogItem {
  id: number;
  kind: string;
  sent_at: string;
  assignment: AssignmentBrief | null;
}

interface NotificationHistoryResponse {
  summary: {
    pending_count: number;
    delivered_count: number;
    deadline_enabled: boolean;
    lead_hours: number;
    new_assignment: boolean;
  };
  reminders: ReminderItem[];
  logs: NotificationLogItem[];
}

type ViewTab = "ALL" | "QUEUE" | "LOGS";

const TIMESTAMP_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatTimestamp(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return TIMESTAMP_FORMATTER.format(d);
}

function getLogKindBadge(kind: string): { tone: SemanticTone; label: string } {
  if (kind === "DEADLINE") {
    return {
      tone: "warning",
      label: "Deadline Alert",
    };
  }
  if (kind === "NEW_ASSIGNMENT") {
    return {
      tone: "info",
      label: "New Assignment",
    };
  }
  return {
    tone: "success",
    label: kind.replace(/_/g, " "),
  };
}

export default function NotificationHistoryScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isDark = useResolvedDark();

  const [activeTab, setActiveTab] = useState<ViewTab>("ALL");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 4500);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery<NotificationHistoryResponse>({
    queryKey: queryKeys.notificationHistory,
    queryFn: async () => {
      const res = await apiClient.get("/notifications/history/");
      return res.data;
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (reminderId: number) => {
      await apiClient.delete(`/notifications/reminders/${reminderId}/`);
    },
    onMutate: async (reminderId) => {
      Haptics.selectionAsync?.()?.catch?.(() => {});
      await queryClient.cancelQueries({ queryKey: queryKeys.notificationHistory });
      const previous = queryClient.getQueryData<NotificationHistoryResponse>(
        queryKeys.notificationHistory
      );
      if (previous) {
        queryClient.setQueryData<NotificationHistoryResponse>(
          queryKeys.notificationHistory,
          {
            ...previous,
            summary: {
              ...previous.summary,
              pending_count: Math.max(0, previous.summary.pending_count - 1),
            },
            reminders: previous.reminders.filter((r) => r.id !== reminderId),
          }
        );
      }
      setToastMsg("Scheduled reminder dismissed.");
      return { previous };
    },
    onError: (_err, _reminderId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.notificationHistory, context.previous);
      }
      setToastMsg(null);
      showAlertDialog("Error", "Could not dismiss reminder. Please try again.");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notificationHistory });
    },
  });

  type NotificationListEntry =
    | {
        type: "section-header";
        key: string;
        kind: "queue" | "logs";
        title: string;
        spacedTop?: boolean;
      }
    | {
        type: "reminder";
        key: string;
        item: ReminderItem;
        formattedRemindAt: string;
      }
    | { type: "empty-queue"; key: string }
    | {
        type: "log";
        key: string;
        item: NotificationLogItem;
        formattedSentAt: string;
        badge: { tone: SemanticTone; label: string };
      }
    | { type: "empty-logs"; key: string };

  const entriesByTab = useMemo<Record<ViewTab, NotificationListEntry[]>>(() => {
    const queueEntries: NotificationListEntry[] = [
      {
        type: "section-header",
        key: "header-queue",
        kind: "queue",
        title: `Scheduled Reminders (${data?.reminders.length ?? 0})`,
      },
    ];
    if (data && data.reminders.length > 0) {
      data.reminders.forEach((item) =>
        queueEntries.push({
          type: "reminder",
          key: `rem-${item.id}`,
          item,
          formattedRemindAt: formatTimestamp(item.remind_at),
        })
      );
    } else {
      queueEntries.push({ type: "empty-queue", key: "empty-queue" });
    }

    const logsHeaderBase = {
      type: "section-header" as const,
      key: "header-logs",
      kind: "logs" as const,
      title: `Delivery History (${data?.logs.length ?? 0})`,
    };
    const logItems: NotificationListEntry[] =
      data && data.logs.length > 0
        ? data.logs.map((item) => ({
            type: "log" as const,
            key: `log-${item.id}`,
            item,
            formattedSentAt: formatTimestamp(item.sent_at),
            badge: getLogKindBadge(item.kind),
          }))
        : [{ type: "empty-logs" as const, key: "empty-logs" }];

    return {
      ALL: [...queueEntries, { ...logsHeaderBase, spacedTop: true }, ...logItems],
      QUEUE: queueEntries,
      LOGS: [logsHeaderBase, ...logItems],
    };
  }, [data]);

  const listData = entriesByTab[activeTab];

  const handleDismissReminder = useCallback(
    (reminderId: number) => {
      dismissMutation.mutate(reminderId);
    },
    [dismissMutation]
  );

  const handleOpenAssignment = useCallback(
    (assignmentId: number) => {
      router.push(`/assignment/${assignmentId}`);
    },
    [router]
  );

  const handlePrefetchAssignment = useCallback(
    (assignmentId: number) => {
      prefetchAssignmentDetail(queryClient, assignmentId);
    },
    [queryClient]
  );

  const keyExtractor = useCallback((item: NotificationListEntry) => item.key, []);
  const getItemType = useCallback((item: NotificationListEntry) => item.type, []);

  const renderItem = useCallback(
    ({ item }: { item: NotificationListEntry }) => {
      if (item.type === "section-header") {
        return (
          <View
            className={`flex-row items-center mb-2.5 ${
              item.spacedTop ? "mt-3.5" : ""
            }`}
          >
            {item.kind === "queue" ? (
              <Clock size={15} color={isDark ? "#60a5fa" : "#2563eb"} />
            ) : (
              <Send size={15} color={isDark ? "#60a5fa" : "#2563eb"} />
            )}
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
              {item.title}
            </Text>
          </View>
        );
      }

      if (item.type === "empty-queue") {
        return (
          <View
            testID="notifications-empty-queue"
            className="bg-white dark:bg-slate-900 rounded-[16px] p-6 mb-3 items-center"
          >
            <Bell size={32} color="#94a3b8" />
            <Text className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc] mt-2">
              No Scheduled Reminders
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1">
              Reminders are automatically queued when assignments have deadlines and alerts are enabled.
            </Text>
          </View>
        );
      }

      if (item.type === "empty-logs") {
        return (
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 items-center">
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              No notifications have been delivered yet.
            </Text>
          </View>
        );
      }

      if (item.type === "reminder") {
        return (
          <ReminderCard
            rem={item.item}
            formattedRemindAt={item.formattedRemindAt}
            isDark={isDark}
            onDismiss={handleDismissReminder}
            onOpenAssignment={handleOpenAssignment}
            onPrefetchAssignment={handlePrefetchAssignment}
          />
        );
      }

      return (
        <DeliveryLogCard
          log={item.item}
          formattedSentAt={item.formattedSentAt}
          badge={item.badge}
          onOpenAssignment={handleOpenAssignment}
          onPrefetchAssignment={handlePrefetchAssignment}
        />
      );
    },
    [
      handleDismissReminder,
      handleOpenAssignment,
      handlePrefetchAssignment,
      isDark,
    ]
  );

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      {/* Header Bar */}
      <View className="flex-row items-center justify-between px-4 pt-2 pb-3">
        <View className="flex-row items-center flex-1 mr-2">
          <PressableScale
            haptic="selection"
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            containerClassName="mr-3"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#090d16"} />
          </PressableScale>
          <View>
            <Text className="text-xl font-bold text-[#090d16] dark:text-[#f8fafc]">
              Reminders & Alerts
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Scheduled queue & delivery log
            </Text>
          </View>
        </View>

        {data?.summary && (
          <SemanticBadge
            label={
              data.summary.deadline_enabled
                ? `${data.summary.lead_hours}h lead`
                : "Paused"
            }
            tone={data.summary.deadline_enabled ? "info" : "neutral"}
            mono
          />
        )}
      </View>

      {/* Pinned Feedback Banner */}
      {toastMsg && (
        <View className="mx-4 mt-2 mb-1 flex-row items-center justify-between bg-emerald-50 dark:bg-emerald-950/80 p-3.5 rounded-[12px]">
          <View className="flex-row items-center flex-1 mr-2">
            <CheckCircle2 size={18} color="#16a34a" />
            <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 ml-2.5 flex-1">
              {toastMsg}
            </Text>
          </View>
          <PressableScale
            haptic="selection"
            onPress={() => setToastMsg(null)}
            className="min-w-[48px] min-h-[48px] items-center justify-center"
          >
            <X size={15} color="#16a34a" />
          </PressableScale>
        </View>
      )}

      {isLoading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#2563eb" />
          <Text className="text-xs text-slate-500 dark:text-slate-400 mt-3">
            Loading reminder schedule...
          </Text>
        </View>
      ) : (
        <>
          <View className="px-5 pt-2">
            {/* Summary Strip */}
            <View
              testID="notifications-summary-strip"
              className="flex-row gap-2.5 mb-5"
            >
              {[
                {
                  label: "Queued",
                  value: `${data?.summary.pending_count ?? 0}`,
                },
                {
                  label: "Delivered",
                  value: `${data?.summary.delivered_count ?? 0}`,
                },
                {
                  label: "Lead Time",
                  value: `${data?.summary.lead_hours ?? 24}h`,
                },
              ].map((stat) => (
                <View
                  key={stat.label}
                  className="flex-1 bg-white dark:bg-slate-900 p-3.5 rounded-[16px]"
                >
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {stat.label}
                  </Text>
                  <Text className="text-xl font-mono font-bold mt-0.5 text-[#090d16] dark:text-[#f8fafc]">
                    {stat.value}
                  </Text>
                </View>
              ))}
            </View>

            {/* Segmented Filter */}
            <View
              testID="notifications-segmented-filter"
              className="flex-row bg-white dark:bg-slate-900 p-1.5 rounded-[16px] mb-4 gap-1.5"
            >
              {[
                { key: "ALL" as ViewTab, label: "All" },
                { key: "QUEUE" as ViewTab, label: "Scheduled Queue" },
                { key: "LOGS" as ViewTab, label: "Delivery Log" },
              ].map((tab) => {
                const isSelected = activeTab === tab.key;
                return (
                  <PressableScale
                    key={tab.key}
                    haptic="selection"
                    onPress={() => setActiveTab(tab.key)}
                    containerClassName="flex-1"
                  >
                    <View
                      className="min-h-[48px] rounded-xl items-center justify-center"
                      style={{
                        borderRadius: 12,
                        overflow: "hidden",
                        backgroundColor: isSelected ? "#2563eb" : "transparent",
                      }}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          isSelected
                            ? "text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {tab.label}
                      </Text>
                    </View>
                  </PressableScale>
                );
              })}
            </View>
          </View>

          <FlashList
            data={listData}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 48 }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => {
                  refetch();
                }}
              />
            }
            renderItem={renderItem}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const ReminderCard = memo(function ReminderCard({
  rem,
  formattedRemindAt,
  isDark,
  onDismiss,
  onOpenAssignment,
  onPrefetchAssignment,
}: {
  rem: ReminderItem;
  formattedRemindAt: string;
  isDark: boolean;
  onDismiss: (id: number) => void;
  onOpenAssignment: (id: number) => void;
  onPrefetchAssignment: (id: number) => void;
}) {
  return (
    <View className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-3">
      <View className="flex-row items-center justify-between mb-2">
        <SemanticBadge
          label={`${rem.channel === "EMAIL" ? "Email" : "In-App"} at ${formattedRemindAt}`}
          tone="info"
          icon={
            rem.channel === "EMAIL" ? (
              <Mail size={11} color={isDark ? "#60a5fa" : "#2563eb"} />
            ) : (
              <Bell size={11} color={isDark ? "#60a5fa" : "#2563eb"} />
            )
          }
          mono
        />

        <PressableScale
          haptic="selection"
          onPress={() => onDismiss(rem.id)}
          accessibilityLabel="Dismiss scheduled reminder"
          className="flex-row items-center px-3 min-h-[48px] rounded-[8px] bg-slate-100 dark:bg-slate-800"
        >
          <BellOff size={12} color={isDark ? "#cbd5e1" : "#475569"} />
          <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 ml-1">
            Dismiss
          </Text>
        </PressableScale>
      </View>

      <PressableScale
        disabled={!rem.assignment}
        onPress={() => {
          if (rem.assignment) {
            onOpenAssignment(rem.assignment.id);
          }
        }}
        onPressIn={() => {
          if (rem.assignment) {
            onPrefetchAssignment(rem.assignment.id);
          }
        }}
        className="flex-row items-center justify-between min-h-[48px]"
      >
        <View className="flex-1 mr-2">
          <Text
            className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc]"
            numberOfLines={2}
          >
            {rem.assignment?.title || "Scheduled Assignment"}
          </Text>
          {rem.assignment?.subject_name && (
            <Text
              className="text-xs font-medium mt-0.5"
              style={{
                color: rem.assignment.subject_color || "#3b82f6",
              }}
              numberOfLines={1}
            >
              {rem.assignment.subject_name}
            </Text>
          )}
        </View>
        {rem.assignment && <ChevronRight size={16} color="#94a3b8" />}
      </PressableScale>
    </View>
  );
});

const DeliveryLogCard = memo(function DeliveryLogCard({
  log,
  formattedSentAt,
  badge,
  onOpenAssignment,
  onPrefetchAssignment,
}: {
  log: NotificationLogItem;
  formattedSentAt: string;
  badge: { tone: SemanticTone; label: string };
  onOpenAssignment: (id: number) => void;
  onPrefetchAssignment: (id: number) => void;
}) {
  return (
    <PressableScale
      disabled={!log.assignment}
      onPress={() => {
        if (log.assignment) {
          onOpenAssignment(log.assignment.id);
        }
      }}
      onPressIn={() => {
        if (log.assignment) {
          onPrefetchAssignment(log.assignment.id);
        }
      }}
      containerClassName="mb-3"
      className="bg-white dark:bg-slate-900 rounded-[16px] p-4"
    >
      <View className="flex-row items-center justify-between mb-1.5">
        <SemanticBadge label={badge.label} tone={badge.tone} />
        <Text className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {formattedSentAt}
        </Text>
      </View>

      <View className="flex-row items-center justify-between">
        <View className="flex-1 mr-2">
          <Text
            className="text-sm font-bold text-[#090d16] dark:text-[#f8fafc]"
            numberOfLines={2}
          >
            {log.assignment?.title || "System Notification"}
          </Text>
          {log.assignment?.subject_name && (
            <Text
              className="text-xs font-medium mt-0.5"
              style={{
                color: log.assignment.subject_color || "#3b82f6",
              }}
              numberOfLines={1}
            >
              {log.assignment.subject_name}
            </Text>
          )}
        </View>
        {log.assignment && <ChevronRight size={16} color="#94a3b8" />}
      </View>
    </PressableScale>
  );
});
