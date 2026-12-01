import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  Link2,
  RefreshCw,
  X,
} from "lucide-react-native";
import { apiClient } from "@/services/apiClient";
import {
  connectMicrosoftAccount,
  mapMicrosoftOAuthError,
  MicrosoftAccountStatus,
} from "@/services/microsoftAuthService";
import { useThemeStore } from "@/stores/themeStore";

interface SyncCursorItem {
  subject_id: number;
  subject_name: string;
  subject_color: string;
  last_ok_at: string | null;
  last_error: string;
  has_delta_token: boolean;
}

interface SyncRunItem {
  id: number;
  started_at: string;
  finished_at: string | null;
  new_count: number;
  updated_count: number;
  result: "SUCCESS" | "PARTIAL" | "FAILED";
}

interface AssignmentEventItem {
  id: number;
  kind: string;
  created_at: string;
  assignment: {
    id: number;
    title: string;
    subject_name: string | null;
    subject_color: string | null;
  } | null;
}

interface SyncHistoryResponse {
  summary: {
    total_runs: number;
    total_events: number;
    last_sync_at: string | null;
  };
  microsoft_account?: MicrosoftAccountStatus;
  cursors: SyncCursorItem[];
  runs: SyncRunItem[];
  events: AssignmentEventItem[];
}

interface SyncReportResponse {
  created_count: number;
  updated_count: number;
  unchanged_count: number;
  events_emitted: number;
  result: "SUCCESS" | "PARTIAL" | "FAILED";
  message: string;
}

type DiagnosticTab = "ALL" | "RUNS" | "EVENTS";

interface SyncBannerState {
  result: "SUCCESS" | "PARTIAL" | "FAILED";
  message: string;
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getEventBadgeStyle(kind: string): {
  bg: string;
  text: string;
  label: string;
} {
  if (kind === "ASSIGNMENT_CREATED" || kind === "CREATED") {
    return {
      bg: "bg-emerald-50 dark:bg-emerald-950/70",
      text: "text-emerald-700 dark:text-emerald-300",
      label: "New Task",
    };
  }
  if (kind === "ASSIGNMENT_UPDATED") {
    return {
      bg: "bg-brand-50 dark:bg-brand-950/70",
      text: "text-brand-700 dark:text-brand-300",
      label: "Updated",
    };
  }
  if (kind === "DEADLINE_CHANGED" || kind === "DUE_CHANGED") {
    return {
      bg: "bg-amber-50 dark:bg-amber-950/70",
      text: "text-amber-700 dark:text-amber-300",
      label: "Due Changed",
    };
  }
  if (kind === "NOTIFICATION_CAPTURED") {
    return {
      bg: "bg-sky-50 dark:bg-sky-950/70",
      text: "text-sky-700 dark:text-sky-300",
      label: "Captured",
    };
  }
  return {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
    label: kind.replace(/_/g, " "),
  };
}

function extractSyncErrorPayload(err: unknown): {
  errorCode?: string;
  needsReconnect: boolean;
  detail: string;
} {
  if (err && typeof err === "object" && "response" in err) {
    const data = (
      err as {
        response?: {
          data?: {
            error_code?: string;
            needs_reconnect?: boolean;
            detail?: string;
          };
        };
      }
    ).response?.data;
    if (data) {
      const errorCode = data.error_code;
      const needsReconnect =
        Boolean(data.needs_reconnect) ||
        errorCode === "microsoft_reconnect_required" ||
        errorCode === "consent_required" ||
        errorCode === "admin_consent_required";
      return {
        errorCode,
        needsReconnect,
        detail:
          data.detail ||
          mapMicrosoftOAuthError(errorCode, "Could not execute Microsoft Teams sync."),
      };
    }
  }
  if (err instanceof Error && err.message) {
    return { needsReconnect: false, detail: err.message };
  }
  return {
    needsReconnect: false,
    detail: "Could not execute Microsoft Teams sync.",
  };
}

export default function SyncHistoryScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const [activeTab, setActiveTab] = useState<DiagnosticTab>("ALL");
  const [syncReportBanner, setSyncReportBanner] =
    useState<SyncBannerState | null>(null);
  const [reconnectRequested, setReconnectRequested] = useState(false);
  const [reconnectMessage, setReconnectMessage] = useState<string | null>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);

  useEffect(() => {
    if (!syncReportBanner || syncReportBanner.result !== "SUCCESS") return;
    const timer = setTimeout(() => setSyncReportBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [syncReportBanner]);

  const { data, isLoading, isRefetching, refetch } =
    useQuery<SyncHistoryResponse>({
      queryKey: ["sync-history"],
      queryFn: async () => {
        const res = await apiClient.get("/sync/history/");
        return res.data;
      },
    });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<SyncReportResponse>("/sync/teams/");
      return res.data;
    },
    onSuccess: async (report) => {
      setReconnectRequested(false);
      setReconnectMessage(null);
      await queryClient.invalidateQueries({ queryKey: ["sync-history"] });
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      queryClient.invalidateQueries({ queryKey: ["academic-terms"] });
      queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
      setSyncReportBanner({
        result: report.result || "SUCCESS",
        message: report.message,
      });
    },
    onError: (err: unknown) => {
      const parsed = extractSyncErrorPayload(err);
      if (parsed.needsReconnect) {
        setReconnectRequested(true);
        setReconnectMessage(parsed.detail);
        setSyncReportBanner(null);
        return;
      }
      setSyncReportBanner({
        result: "FAILED",
        message: parsed.detail,
      });
    },
  });

  const handleReconnect = async () => {
    setIsReconnecting(true);
    setReconnectMessage(null);
    try {
      const result = await connectMicrosoftAccount();
      if (result.status === "connected") {
        setReconnectRequested(false);
        await queryClient.invalidateQueries({ queryKey: ["sync-history"] });
        queryClient.invalidateQueries({ queryKey: ["profile"] });
        setSyncReportBanner({
          result: "SUCCESS",
          message: "Microsoft account reconnected. You can sync your classes now.",
        });
      }
    } catch (err) {
      const parsed = extractSyncErrorPayload(err);
      setReconnectRequested(true);
      setReconnectMessage(parsed.detail);
    } finally {
      setIsReconnecting(false);
    }
  };

  const showReconnectBanner =
    Boolean(data?.microsoft_account?.needs_reconnect) || reconnectRequested;
  const latestRun = data?.runs[0];
  const failingCursors = useMemo(
    () => (data?.cursors ?? []).filter((cursor) => Boolean(cursor.last_error)),
    [data?.cursors]
  );
  const showPartialErrorBanner =
    latestRun?.result === "PARTIAL" ||
    latestRun?.result === "FAILED" ||
    failingCursors.length > 0;

  const showRuns = activeTab === "ALL" || activeTab === "RUNS";
  const showEvents = activeTab === "ALL" || activeTab === "EVENTS";

  type SyncListEntry =
    | {
        type: "section-header";
        key: string;
        kind: "runs" | "events";
        title: string;
      }
    | { type: "run"; key: string; item: SyncRunItem }
    | { type: "empty-runs"; key: string }
    | { type: "event"; key: string; item: AssignmentEventItem }
    | { type: "empty-events"; key: string };

  const listData = useMemo<SyncListEntry[]>(() => {
    const entries: SyncListEntry[] = [];
    if (showRuns) {
      entries.push({
        type: "section-header",
        key: "header-runs",
        kind: "runs",
        title: `Recent Sync Runs (${data?.runs.length ?? 0})`,
      });
      if (data && data.runs.length > 0) {
        data.runs.forEach((item) =>
          entries.push({ type: "run", key: `run-${item.id}`, item })
        );
      } else {
        entries.push({ type: "empty-runs", key: "empty-runs" });
      }
    }
    if (showEvents) {
      entries.push({
        type: "section-header",
        key: "header-events",
        kind: "events",
        title: `Assignment Event Stream (${data?.events.length ?? 0})`,
      });
      if (data && data.events.length > 0) {
        data.events.forEach((item) =>
          entries.push({ type: "event", key: `evt-${item.id}`, item })
        );
      } else {
        entries.push({ type: "empty-events", key: "empty-events" });
      }
    }
    return entries;
  }, [data, showRuns, showEvents]);

  const bannerTone =
    syncReportBanner?.result === "PARTIAL"
      ? {
          bg: "bg-amber-50 dark:bg-amber-950/80",
          text: "text-amber-900 dark:text-amber-200",
          iconColor: "#d97706",
          title: "Partial Sync",
        }
      : syncReportBanner?.result === "FAILED"
      ? {
          bg: "bg-rose-50 dark:bg-rose-950/80",
          text: "text-rose-900 dark:text-rose-200",
          iconColor: "#e11d48",
          title: "Sync Failed",
        }
      : {
          bg: "bg-emerald-50 dark:bg-emerald-950/80",
          text: "text-emerald-900 dark:text-emerald-200",
          iconColor: "#10b981",
          title: "Sync Completed",
        };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-50 dark:bg-slate-950"
    >
      {/* Header Bar */}
      <View className="flex-row items-center justify-between px-5 pt-2 pb-3 bg-slate-50 dark:bg-slate-950">
        <View className="flex-row items-center flex-1 mr-2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center mr-3"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#0f172a"} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-xl font-bold text-slate-900 dark:text-white">
              Sync Diagnostics
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Runs, cursors & event stream
            </Text>
          </View>
        </View>

        <Pressable
          testID="sync-now-button"
          onPress={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          accessibilityRole="button"
          accessibilityLabel="Sync from Teams"
          className="flex-row items-center justify-center bg-brand-600 px-4 min-h-[48px] rounded-[12px]"
        >
          {syncMutation.isPending ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <RefreshCw size={15} color="#ffffff" />
          )}
          <Text className="text-xs font-semibold text-white ml-2">
            {syncMutation.isPending ? "Syncing..." : "Sync Now"}
          </Text>
        </Pressable>
      </View>

      {/* Immediate Sync Report Banner */}
      {syncReportBanner && (
        <View
          testID="sync-report-banner"
          className={`mx-5 mt-2 mb-1 flex-row items-center justify-between ${bannerTone.bg} p-4 rounded-[16px]`}
        >
          <View className="flex-row items-start flex-1 mr-2">
            {syncReportBanner.result === "SUCCESS" ? (
              <CheckCircle2 size={18} color={bannerTone.iconColor} />
            ) : (
              <AlertTriangle size={18} color={bannerTone.iconColor} />
            )}
            <View className="ml-2.5 flex-1">
              <Text className={`text-xs font-bold ${bannerTone.text}`}>
                {bannerTone.title}
              </Text>
              <Text className={`text-xs mt-0.5 leading-4 ${bannerTone.text}`}>
                {syncReportBanner.message}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setSyncReportBanner(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss sync report"
            className="w-12 h-12 min-h-[48px] items-center justify-center rounded-[12px]"
          >
            <X size={16} color={bannerTone.iconColor} />
          </Pressable>
        </View>
      )}

      {isLoading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#2563eb" />
          <Text className="text-xs text-slate-500 dark:text-slate-400 mt-3">
            Loading sync diagnostics...
          </Text>
        </View>
      ) : (
        <FlashList
          data={listData}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 48,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetch();
              }}
            />
          }
          ListHeaderComponent={
            <>
              {/* Reconnect & Admin-Consent Banner */}
              {showReconnectBanner && (
                <View
                  testID="sync-reconnect-banner"
                  className="bg-amber-50 dark:bg-amber-950/70 rounded-[16px] p-4 mb-4"
                >
                  <View className="flex-row items-start">
                    <AlertTriangle size={18} color="#d97706" />
                    <View className="ml-2.5 flex-1">
                      <Text className="text-sm font-bold text-amber-950 dark:text-amber-200">
                        Reconnect Microsoft Account
                      </Text>
                      <Text className="text-xs text-amber-900 dark:text-amber-300 mt-1 leading-4">
                        {reconnectMessage ||
                          "Your Microsoft school session expired or consent was revoked. Reconnect to resume Institutional Graph sync."}
                      </Text>
                      <Text className="text-[11px] text-amber-800/90 dark:text-amber-300/80 mt-1.5 leading-4">
                        If your school IT admin has not approved Education permissions yet, sign-in may stay pending until admin consent is granted.
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    testID="sync-reconnect-button"
                    onPress={() => {
                      void handleReconnect();
                    }}
                    disabled={isReconnecting}
                    accessibilityRole="button"
                    accessibilityLabel="Reconnect Microsoft Account"
                    className="mt-3 bg-brand-600 rounded-[12px] min-h-[48px] flex-row items-center justify-center px-4"
                  >
                    {isReconnecting ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Link2 size={15} color="#ffffff" />
                    )}
                    <Text className="text-xs font-semibold text-white ml-2">
                      {isReconnecting
                        ? "Reconnecting..."
                        : "Reconnect Microsoft Account"}
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Partial / Failed Run Summary Banner */}
              {showPartialErrorBanner && (
                <View
                  testID="sync-partial-error-banner"
                  className={`rounded-[16px] p-4 mb-4 flex-row items-start ${
                    latestRun?.result === "FAILED"
                      ? "bg-rose-50 dark:bg-rose-950/70"
                      : "bg-amber-50 dark:bg-amber-950/70"
                  }`}
                >
                  <AlertCircle
                    size={18}
                    color={
                      latestRun?.result === "FAILED" ? "#e11d48" : "#d97706"
                    }
                  />
                  <View className="ml-2.5 flex-1">
                    <Text
                      className={`text-sm font-bold ${
                        latestRun?.result === "FAILED"
                          ? "text-rose-900 dark:text-rose-200"
                          : "text-amber-950 dark:text-amber-200"
                      }`}
                    >
                      {latestRun?.result === "FAILED"
                        ? "Last Sync Failed"
                        : "Partial Sync Warning"}
                    </Text>
                    <Text
                      className={`text-xs mt-0.5 leading-4 ${
                        latestRun?.result === "FAILED"
                          ? "text-rose-800 dark:text-rose-300"
                          : "text-amber-900 dark:text-amber-300"
                      }`}
                    >
                      {failingCursors.length > 0
                        ? `${failingCursors.length} course cursor(s) reported an error. Healthy courses still synced.`
                        : "Some courses could not be synced during the latest run."}
                    </Text>
                  </View>
                </View>
              )}

              {/* Summary Strip */}
              <View className="flex-row gap-2.5 mb-5">
                <View className="flex-1 bg-white dark:bg-slate-900 p-4 rounded-[16px]">
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Sync Runs
                  </Text>
                  <Text className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">
                    {data?.summary.total_runs ?? 0}
                  </Text>
                </View>
                <View className="flex-1 bg-white dark:bg-slate-900 p-4 rounded-[16px]">
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Events
                  </Text>
                  <Text className="text-xl font-bold font-mono text-brand-600 dark:text-brand-400 mt-1">
                    {data?.summary.total_events ?? 0}
                  </Text>
                </View>
                <View className="flex-1 bg-white dark:bg-slate-900 p-4 rounded-[16px]">
                  <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Cursors
                  </Text>
                  <Text className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">
                    {data?.cursors.length ?? 0}
                  </Text>
                </View>
              </View>

              {/* Course Sync Cursors */}
              {data && data.cursors.length > 0 && (
                <View className="mb-6">
                  <View className="flex-row items-center mb-2.5">
                    <Database
                      size={15}
                      color={isDark ? "#60a5fa" : "#2563eb"}
                    />
                    <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
                      Course Sync Cursors
                    </Text>
                  </View>

                  {data.cursors.map((cursor) => (
                    <View
                      key={cursor.subject_id}
                      className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-2.5"
                    >
                      <View className="flex-row items-center justify-between mb-1">
                        <View className="flex-row items-center flex-1 mr-2">
                          <View
                            className="w-2.5 h-2.5 rounded-full mr-2 flex-shrink-0"
                            style={{
                              backgroundColor: cursor.subject_color || "#3b82f6",
                            }}
                          />
                          <Text
                            className="text-sm font-bold text-slate-900 dark:text-white flex-shrink"
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {cursor.subject_name}
                          </Text>
                        </View>

                        <View
                          className={`px-2.5 py-1 rounded-[8px] flex-shrink-0 ${
                            cursor.last_error
                              ? "bg-rose-50 dark:bg-rose-950/70"
                              : cursor.has_delta_token
                              ? "bg-emerald-50 dark:bg-emerald-950/70"
                              : "bg-slate-100 dark:bg-slate-800"
                          }`}
                        >
                          <Text
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                              cursor.last_error
                                ? "text-rose-700 dark:text-rose-300"
                                : cursor.has_delta_token
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {cursor.last_error
                              ? "Error"
                              : cursor.has_delta_token
                              ? "Delta Ready"
                              : "Idle"}
                          </Text>
                        </View>
                      </View>

                      <Text className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Last OK: {formatTimestamp(cursor.last_ok_at)}
                      </Text>
                      {cursor.last_error ? (
                        <View className="bg-rose-50 dark:bg-rose-950/60 rounded-[12px] p-2.5 mt-2">
                          <Text className="text-xs text-rose-700 dark:text-rose-300 leading-4">
                            {cursor.last_error}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}

              {/* Segmented Tab Filter */}
              <View className="flex-row bg-slate-200/70 dark:bg-slate-900 p-1.5 rounded-[12px] mb-5">
                {[
                  { key: "ALL" as DiagnosticTab, label: "All Logs" },
                  { key: "RUNS" as DiagnosticTab, label: "Sync Runs" },
                  { key: "EVENTS" as DiagnosticTab, label: "Event Stream" },
                ].map((tab) => {
                  const isSelected = activeTab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setActiveTab(tab.key)}
                      accessibilityRole="button"
                      className={`flex-1 min-h-[48px] justify-center items-center rounded-[12px] ${
                        isSelected ? "bg-brand-600" : "bg-transparent"
                      }`}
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
                    </Pressable>
                  );
                })}
              </View>
            </>
          }
          renderItem={({ item }) => {
            if (item.type === "section-header") {
              return (
                <View
                  className={`flex-row items-center mb-2.5 ${
                    item.kind === "events" && showRuns ? "mt-3.5" : ""
                  }`}
                >
                  {item.kind === "runs" ? (
                    <Clock size={15} color={isDark ? "#60a5fa" : "#2563eb"} />
                  ) : (
                    <Activity
                      size={15}
                      color={isDark ? "#60a5fa" : "#2563eb"}
                    />
                  )}
                  <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
                    {item.title}
                  </Text>
                </View>
              );
            }

            if (item.type === "empty-runs") {
              return (
                <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-3 items-center">
                  <Text className="text-xs text-slate-500 dark:text-slate-400">
                    No sync runs recorded yet. Tap &ldquo;Sync Now&rdquo; above
                    to start.
                  </Text>
                </View>
              );
            }

            if (item.type === "empty-events") {
              return (
                <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 items-center">
                  <Text className="text-xs text-slate-500 dark:text-slate-400">
                    No assignment ingestion events recorded yet.
                  </Text>
                </View>
              );
            }

            if (item.type === "run") {
              const run = item.item;
              const isSuccess = run.result === "SUCCESS";
              const isPartial = run.result === "PARTIAL";
              const resultPillBg = isSuccess
                ? "bg-emerald-50 dark:bg-emerald-950/70"
                : isPartial
                ? "bg-amber-50 dark:bg-amber-950/70"
                : "bg-rose-50 dark:bg-rose-950/70";
              const resultPillText = isSuccess
                ? "text-emerald-700 dark:text-emerald-300"
                : isPartial
                ? "text-amber-700 dark:text-amber-300"
                : "text-rose-700 dark:text-rose-300";

              return (
                <View className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-2.5 flex-row items-center justify-between">
                  <View className="flex-row items-center flex-1 mr-2">
                    {isSuccess ? (
                      <CheckCircle2 size={18} color="#10b981" />
                    ) : (
                      <AlertCircle
                        size={18}
                        color={isPartial ? "#d97706" : "#e11d48"}
                      />
                    )}
                    <View className="ml-3 flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                          Run #{run.id}
                        </Text>
                        <View className={`px-2 py-0.5 rounded-[8px] ${resultPillBg}`}>
                          <Text
                            className={`text-[10px] font-bold uppercase tracking-wider ${resultPillText}`}
                          >
                            {run.result}
                          </Text>
                        </View>
                      </View>
                      <Text className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                        {formatTimestamp(run.started_at)}
                      </Text>
                    </View>
                  </View>

                  <View className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-[8px]">
                    <Text className="text-xs font-semibold font-mono text-slate-700 dark:text-slate-200">
                      +{run.new_count} new · {run.updated_count} upd
                    </Text>
                  </View>
                </View>
              );
            }

            const evt = item.item;
            const style = getEventBadgeStyle(evt.kind);
            return (
              <Pressable
                disabled={!evt.assignment}
                onPress={() => {
                  if (evt.assignment) {
                    router.push(`/assignment/${evt.assignment.id}`);
                  }
                }}
                accessibilityRole={evt.assignment ? "button" : undefined}
                className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-2.5"
              >
                <View className="flex-row items-center justify-between mb-1.5">
                  <View className={`px-2.5 py-1 rounded-[8px] ${style.bg}`}>
                    <Text className={`text-[11px] font-bold ${style.text}`}>
                      {style.label}
                    </Text>
                  </View>
                  <Text className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {formatTimestamp(evt.created_at)}
                  </Text>
                </View>

                <View className="flex-row items-center justify-between">
                  <View className="flex-1 mr-2">
                    <Text
                      className="text-sm font-bold text-slate-900 dark:text-white"
                      numberOfLines={2}
                    >
                      {evt.assignment?.title || "Assignment event"}
                    </Text>
                    {evt.assignment?.subject_name && (
                      <Text
                        className="text-xs font-medium mt-0.5"
                        style={{
                          color: evt.assignment.subject_color || "#3b82f6",
                        }}
                        numberOfLines={1}
                      >
                        {evt.assignment.subject_name}
                      </Text>
                    )}
                  </View>
                  {evt.assignment && <ChevronRight size={16} color="#94a3b8" />}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
