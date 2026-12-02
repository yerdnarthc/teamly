import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";
import { useReducedMotion } from "react-native-reanimated";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  Link2,
  RefreshCw,
  X,
} from "lucide-react-native";
import {
  AnimatedSegmentedControl,
  AnimatedSkeletonBlock,
  AnimatedStatusBanner,
  PressableRow,
  SpinningIcon,
} from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import { apiClient } from "@/services/apiClient";
import {
  connectMicrosoftAccount,
  mapMicrosoftOAuthError,
  MicrosoftAccountStatus,
} from "@/services/microsoftAuthService";
import {
  getNotificationCaptureSnapshot,
  type NotificationCaptureSnapshot,
  type NotificationCaptureStatus,
} from "@/services/notificationCaptureService";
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

const DIAGNOSTIC_TAB_OPTIONS: {
  key: DiagnosticTab;
  label: string;
  testID: string;
}[] = [
  { key: "ALL", label: "All Logs", testID: "sync-tab-all" },
  { key: "RUNS", label: "Sync Runs", testID: "sync-tab-runs" },
  { key: "EVENTS", label: "Event Stream", testID: "sync-tab-events" },
];

const RESULT_TONE_MAP: Record<
  SyncRunItem["result"],
  {
    bannerBg: string;
    bannerText: string;
    pillBg: string;
    pillText: string;
    iconColor: string;
    title: string;
  }
> = {
  SUCCESS: {
    bannerBg: "bg-emerald-50 dark:bg-emerald-950/80",
    bannerText: "text-emerald-900 dark:text-emerald-200",
    pillBg: "bg-emerald-50 dark:bg-emerald-950/70",
    pillText: "text-emerald-700 dark:text-emerald-300",
    iconColor: "#10b981",
    title: "Sync Completed",
  },
  PARTIAL: {
    bannerBg: "bg-amber-50 dark:bg-amber-950/80",
    bannerText: "text-amber-900 dark:text-amber-200",
    pillBg: "bg-amber-50 dark:bg-amber-950/70",
    pillText: "text-amber-700 dark:text-amber-300",
    iconColor: "#d97706",
    title: "Partial Sync",
  },
  FAILED: {
    bannerBg: "bg-rose-50 dark:bg-rose-950/80",
    bannerText: "text-rose-900 dark:text-rose-200",
    pillBg: "bg-rose-50 dark:bg-rose-950/70",
    pillText: "text-rose-700 dark:text-rose-300",
    iconColor: "#e11d48",
    title: "Sync Failed",
  },
};

const DIRECT_MODE_TONE_MAP: Record<
  NotificationCaptureStatus,
  { bg: string; text: string; label: string }
> = {
  active: {
    bg: "bg-emerald-50 dark:bg-emerald-950/70",
    text: "text-emerald-700 dark:text-emerald-300",
    label: "ACTIVE",
  },
  access_needed: {
    bg: "bg-amber-50 dark:bg-amber-950/70",
    text: "text-amber-700 dark:text-amber-300",
    label: "ACCESS NEEDED",
  },
  paused: {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
    label: "PAUSED",
  },
  unavailable: {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
    label: "UNAVAILABLE",
  },
};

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
          mapMicrosoftOAuthError(
            errorCode,
            "Could not execute Microsoft Teams sync."
          ),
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
  const reducedMotion = Boolean(useReducedMotion());

  const [activeTab, setActiveTab] = useState<DiagnosticTab>("ALL");
  const [syncReportBanner, setSyncReportBanner] =
    useState<SyncBannerState | null>(null);
  const [reconnectRequested, setReconnectRequested] = useState(false);
  const [reconnectMessage, setReconnectMessage] = useState<string | null>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [captureSnapshot, setCaptureSnapshot] =
    useState<NotificationCaptureSnapshot>(() => getNotificationCaptureSnapshot());

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        setCaptureSnapshot(getNotificationCaptureSnapshot());
      }
    });
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    if (!syncReportBanner || syncReportBanner.result !== "SUCCESS") return;
    const timer = setTimeout(() => setSyncReportBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [syncReportBanner]);

  const { data, isLoading, isError, isRefetching, refetch } =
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
          message:
            "Microsoft account reconnected. You can sync your classes now.",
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

  const connectionStatus = showReconnectBanner
    ? { dot: "bg-amber-500", label: "Reconnect Needed" }
    : data?.microsoft_account?.is_connected
    ? { dot: "bg-emerald-500", label: "Connected" }
    : { dot: "bg-slate-400", label: "Not Connected" };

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

  const bannerTone = RESULT_TONE_MAP[syncReportBanner?.result ?? "SUCCESS"];

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      {/* Header Bar */}
      <View className="flex-row items-center justify-between px-5 pt-2 pb-3 bg-slate-100 dark:bg-[#090d16]">
        <View className="flex-row items-center flex-1 mr-2">
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            containerClassName="mr-3"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#0f172a"} />
          </PressableScale>
          <View className="flex-1">
            <Text className="text-xl font-bold text-slate-900 dark:text-white">
              Sync Diagnostics
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Runs, cursors & event stream
            </Text>
          </View>
        </View>

        <PressableScale
          testID="sync-now-button"
          onPress={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          accessibilityLabel="Sync from Teams"
          className={`flex-row items-center justify-center bg-brand-600 px-4 min-h-[48px] rounded-[12px] ${
            syncMutation.isPending ? "opacity-80" : ""
          }`}
        >
          {syncMutation.isPending && reducedMotion ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <SpinningIcon spinning={syncMutation.isPending}>
              <RefreshCw size={15} color="#ffffff" />
            </SpinningIcon>
          )}
          <Text className="text-xs font-semibold text-white ml-2">
            {syncMutation.isPending ? "Syncing..." : "Sync Now"}
          </Text>
        </PressableScale>
      </View>

      {/* Immediate Sync Report Banner */}
      {syncReportBanner && (
        <AnimatedStatusBanner
          testID="sync-report-banner"
          transitionKey={`${syncReportBanner.result}:${syncReportBanner.message}`}
          className={`mx-5 mt-2 mb-1 flex-row items-center justify-between ${bannerTone.bannerBg} p-4 rounded-[16px]`}
        >
          <View className="flex-row items-start flex-1 mr-2">
            {syncReportBanner.result === "SUCCESS" ? (
              <CheckCircle2 size={18} color={bannerTone.iconColor} />
            ) : (
              <AlertTriangle size={18} color={bannerTone.iconColor} />
            )}
            <View className="ml-2.5 flex-1">
              <Text className={`text-xs font-bold ${bannerTone.bannerText}`}>
                {bannerTone.title}
              </Text>
              <Text
                className={`text-xs mt-0.5 leading-4 ${bannerTone.bannerText}`}
              >
                {syncReportBanner.message}
              </Text>
            </View>
          </View>
          <PressableScale
            onPress={() => setSyncReportBanner(null)}
            accessibilityLabel="Dismiss sync report"
            className="w-12 h-12 min-h-[48px] items-center justify-center rounded-[12px]"
          >
            <X size={16} color={bannerTone.iconColor} />
          </PressableScale>
        </AnimatedStatusBanner>
      )}

      {isLoading ? (
        <View testID="sync-loading-skeleton" className="flex-1 px-5 pt-3 gap-3">
          <AnimatedSkeletonBlock className="h-28" />
          <AnimatedSkeletonBlock className="h-12 rounded-[12px]" />
          <AnimatedSkeletonBlock className="h-20" />
          <AnimatedSkeletonBlock className="h-20" />
        </View>
      ) : isError ? (
        <View className="flex-1 px-5 pt-6">
          <View
            testID="sync-error-state"
            className="bg-white dark:bg-slate-900 rounded-[16px] p-6 items-center"
          >
            <AlertCircle size={32} color="#e11d48" />
            <Text className="text-base font-bold text-slate-900 dark:text-white mt-3 text-center">
              Could not load sync diagnostics
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mt-1 text-center leading-5">
              Check your connection and try refreshing your sync history.
            </Text>
            <PressableScale
              testID="sync-retry-button"
              onPress={() => {
                void refetch();
              }}
              containerClassName="mt-4"
              className="bg-brand-600 px-5 min-h-[48px] rounded-[12px] justify-center items-center"
            >
              <Text className="text-base font-semibold text-white">
                Try Again
              </Text>
            </PressableScale>
          </View>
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
                <AnimatedStatusBanner
                  testID="sync-reconnect-banner"
                  transitionKey={reconnectMessage || "needs-reconnect"}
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
                        If your school IT admin has not approved Education
                        permissions yet, sign-in may stay pending until admin
                        consent is granted.
                      </Text>
                    </View>
                  </View>

                  <PressableScale
                    testID="sync-reconnect-button"
                    onPress={() => {
                      void handleReconnect();
                    }}
                    disabled={isReconnecting}
                    accessibilityLabel="Reconnect Microsoft Account"
                    containerClassName="mt-3"
                    className={`bg-brand-600 rounded-[12px] min-h-[48px] flex-row items-center justify-center px-4 ${
                      isReconnecting ? "opacity-80" : ""
                    }`}
                  >
                    {isReconnecting ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Link2 size={15} color="#ffffff" />
                    )}
                    <Text className="text-sm font-semibold text-white ml-2">
                      {isReconnecting
                        ? "Reconnecting..."
                        : "Reconnect Microsoft Account"}
                    </Text>
                  </PressableScale>
                </AnimatedStatusBanner>
              )}

              {/* Partial / Failed Run Summary Banner */}
              {showPartialErrorBanner && (
                <AnimatedStatusBanner
                  testID="sync-partial-error-banner"
                  transitionKey={`${latestRun?.result ?? "cursor"}:${failingCursors.length}`}
                  className={`rounded-[16px] p-4 mb-4 flex-row items-start ${
                    latestRun?.result === "FAILED"
                      ? RESULT_TONE_MAP.FAILED.bannerBg
                      : RESULT_TONE_MAP.PARTIAL.bannerBg
                  }`}
                >
                  <AlertCircle
                    size={18}
                    color={
                      latestRun?.result === "FAILED"
                        ? RESULT_TONE_MAP.FAILED.iconColor
                        : RESULT_TONE_MAP.PARTIAL.iconColor
                    }
                  />
                  <View className="ml-2.5 flex-1">
                    <Text
                      className={`text-sm font-bold ${
                        latestRun?.result === "FAILED"
                          ? RESULT_TONE_MAP.FAILED.bannerText
                          : RESULT_TONE_MAP.PARTIAL.bannerText
                      }`}
                    >
                      {latestRun?.result === "FAILED"
                        ? "Last Sync Failed"
                        : "Partial Sync Warning"}
                    </Text>
                    <Text
                      className={`text-xs mt-0.5 leading-4 ${
                        latestRun?.result === "FAILED"
                          ? RESULT_TONE_MAP.FAILED.bannerText
                          : RESULT_TONE_MAP.PARTIAL.bannerText
                      }`}
                    >
                      {failingCursors.length > 0
                        ? `${failingCursors.length} course cursor(s) reported an error. Healthy courses still synced.`
                        : "Some courses could not be synced during the latest run."}
                    </Text>
                  </View>
                </AnimatedStatusBanner>
              )}

              {/* Unified Sync Health Card */}
              <View className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-5">
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center">
                    <View
                      className={`w-2 h-2 rounded-full mr-2 ${connectionStatus.dot}`}
                    />
                    <Text className="text-sm font-bold text-slate-900 dark:text-white">
                      {connectionStatus.label}
                    </Text>
                  </View>
                  <Text className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Last: {formatTimestamp(data?.summary.last_sync_at ?? null)}
                  </Text>
                </View>

                <View
                  testID="sync-direct-mode-row"
                  className="bg-slate-50 dark:bg-slate-800/70 rounded-[12px] px-3 py-2.5 mb-3 flex-row items-center justify-between"
                >
                  <View className="flex-row items-center flex-1 mr-2">
                    <BellRing
                      size={15}
                      color={isDark ? "#38bdf8" : "#0284c7"}
                    />
                    <View className="ml-2.5 flex-1">
                      <Text className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Student Direct Mode
                      </Text>
                      <Text className="text-[11px] text-slate-500 dark:text-slate-400">
                        {captureSnapshot.supported
                          ? "Android Notification Capture"
                          : "Android native build required"}
                      </Text>
                    </View>
                  </View>
                  <View
                    testID="sync-direct-mode-badge"
                    className={`px-2.5 py-1 rounded-[8px] ${
                      DIRECT_MODE_TONE_MAP[captureSnapshot.status].bg
                    }`}
                  >
                    <Text
                      className={`font-mono text-[10px] font-bold ${
                        DIRECT_MODE_TONE_MAP[captureSnapshot.status].text
                      }`}
                    >
                      {DIRECT_MODE_TONE_MAP[captureSnapshot.status].label}
                    </Text>
                  </View>
                </View>

                <View className="flex-row bg-slate-50 dark:bg-slate-800/70 rounded-[12px] p-3">
                  <View className="flex-1 items-center">
                    <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Runs
                    </Text>
                    <Text className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                      {data?.summary.total_runs ?? 0}
                    </Text>
                  </View>
                  <View className="flex-1 items-center">
                    <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Events
                    </Text>
                    <Text className="text-base font-bold font-mono text-brand-600 dark:text-brand-400 mt-0.5">
                      {data?.summary.total_events ?? 0}
                    </Text>
                  </View>
                  <View className="flex-1 items-center">
                    <Text className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Courses
                    </Text>
                    <Text className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                      {data?.cursors.length ?? 0}
                    </Text>
                  </View>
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
                              backgroundColor:
                                cursor.subject_color || "#3b82f6",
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

              {/* Animated Segmented Tab Filter */}
              <AnimatedSegmentedControl
                options={DIAGNOSTIC_TAB_OPTIONS}
                value={activeTab}
                onChange={setActiveTab}
                className="mb-5"
              />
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
              const tone = RESULT_TONE_MAP[run.result];

              return (
                <View className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-2.5 flex-row items-center justify-between">
                  <View className="flex-row items-center flex-1 mr-2">
                    {run.result === "SUCCESS" ? (
                      <CheckCircle2 size={18} color={tone.iconColor} />
                    ) : (
                      <AlertCircle size={18} color={tone.iconColor} />
                    )}
                    <View className="ml-3 flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text
                          selectable
                          className="text-sm font-bold font-mono text-slate-900 dark:text-white"
                        >
                          Run #{run.id}
                        </Text>
                        <View
                          className={`px-2 py-0.5 rounded-[8px] ${tone.pillBg}`}
                        >
                          <Text
                            className={`text-[10px] font-bold uppercase tracking-wider ${tone.pillText}`}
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
              <PressableRow
                disabled={!evt.assignment}
                onPress={() => {
                  if (evt.assignment) {
                    router.push(`/assignment/${evt.assignment.id}`);
                  }
                }}
                containerClassName="mb-2.5"
                className="bg-white dark:bg-slate-900 rounded-[16px] p-4"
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
              </PressableRow>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
