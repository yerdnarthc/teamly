import React, { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  ChevronRight,
  Database,
  FlaskConical,
  RefreshCw,
  RotateCcw,
} from "lucide-react-native";
import { AnimatedStatusBanner, SpinningIcon } from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import {
  fetchGraphSandboxStatus,
  isDemoFallbackDisabledError,
  mutateGraphSandbox,
  runGraphSandboxSync,
  type GraphSandboxAction,
  type GraphSyncReport,
} from "@/services/graphSandboxService";
import {
  simulateTeamsNotificationCapture,
  type DevSimulationResult,
  type DevSimulationScenario,
} from "@/services/notificationCaptureDevHarness";
import { useThemeStore } from "@/stores/themeStore";
import { isTeamlyDevBuild } from "@/utils/devGuard";

const SANDBOX_ACTION_BUTTONS: {
  action: Exclude<GraphSandboxAction, "reset">;
  testID: string;
  label: string;
  subtitle: string;
}[] = [
  {
    action: "drop_assignment",
    testID: "sandbox-action-drop",
    label: "Drop New Assignment",
    subtitle: "Publish a randomized unseen assignment from the 12-item pool",
  },
  {
    action: "shift_deadline",
    testID: "sandbox-action-shift",
    label: "Shift Random Deadline",
    subtitle: "Move a scheduled due date and record DeadlineHistory(GRAPH)",
  },
  {
    action: "update_instructions",
    testID: "sandbox-action-instructions",
    label: "Update Instructions & Rubric",
    subtitle: "Append a clarification note and read-only Teams attachment",
  },
  {
    action: "upgrade_notification",
    testID: "sandbox-action-upgrade",
    label: "Upgrade Notification Assignment",
    subtitle: "Enable CS 301 / Lab 4: Binary Trees Graph-authoritative fixture",
  },
];

const NOTIF_SIMULATION_BUTTONS: {
  scenario: DevSimulationScenario;
  testID: string;
  label: string;
}[] = [
  {
    scenario: "new_assignment",
    testID: "dev-sim-new-assignment",
    label: "Simulate New Assignment",
  },
  {
    scenario: "deadline_shift",
    testID: "dev-sim-deadline-shift",
    label: "Simulate Deadline Shift",
  },
  {
    scenario: "non_assignment_chat",
    testID: "dev-sim-chat-ignored",
    label: "Simulate Chat (Ignored)",
  },
];

export default function DeveloperToolsScreen() {
  if (!isTeamlyDevBuild()) {
    return null;
  }
  return <DeveloperToolsContent />;
}

function DeveloperToolsContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const theme = useThemeStore((s) => s.theme);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark" || theme === "DARK";

  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionIsError, setActionIsError] = useState(false);
  const [syncReport, setSyncReport] = useState<GraphSyncReport | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<DevSimulationResult | null>(null);

  const statusQuery = useQuery({
    queryKey: ["graph-sandbox-status"],
    queryFn: fetchGraphSandboxStatus,
    retry: false,
  });

  const sandboxDisabled =
    statusQuery.isError && isDemoFallbackDisabledError(statusQuery.error);

  const mutateMutation = useMutation({
    mutationFn: (action: GraphSandboxAction) => mutateGraphSandbox(action),
    onSuccess: (res) => {
      queryClient.setQueryData(["graph-sandbox-status"], res.sandbox);
      setActionIsError(false);
      setActionMessage(res.summary);
    },
    onError: (err: unknown) => {
      setActionIsError(true);
      setActionMessage(
        isDemoFallbackDisabledError(err)
          ? "Backend TEAMS_DEMO_FALLBACK is False (403)."
          : err instanceof Error
            ? err.message
            : "Could not mutate offline Graph sandbox."
      );
    },
  });

  const syncMutation = useMutation({
    mutationFn: runGraphSandboxSync,
    onSuccess: async (report) => {
      setSyncReport(report);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["workload-metrics"] }),
        queryClient.invalidateQueries({ queryKey: ["subjects"] }),
        queryClient.invalidateQueries({ queryKey: ["academic-terms"] }),
        queryClient.invalidateQueries({ queryKey: ["sync-history"] }),
        queryClient.invalidateQueries({ queryKey: ["ai-workspace"] }),
        queryClient.invalidateQueries({ queryKey: ["graph-sandbox-status"] }),
      ]);
    },
    onError: (err: unknown) => {
      setActionIsError(true);
      setActionMessage(
        err instanceof Error ? err.message : "Graph sandbox sync failed."
      );
    },
  });

  const handleConfirmReset = () => {
    Alert.alert(
      "Reset Sandbox State?",
      "This restores the offline Microsoft Graph catalog to its 7-assignment baseline and bumps the sandbox revision.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Sandbox",
          style: "destructive",
          onPress: () => {
            mutateMutation.mutate("reset");
          },
        },
      ]
    );
  };

  const handleSimulateNotif = async (scenario: DevSimulationScenario) => {
    if (simBusy) return;
    setSimBusy(true);
    try {
      const result = await simulateTeamsNotificationCapture(scenario);
      setSimResult(result);
    } catch (err) {
      setSimResult({
        scenario,
        outcome: "ignored",
        message:
          err instanceof Error
            ? err.message
            : "Could not run notification capture simulation.",
      });
    } finally {
      setSimBusy(false);
    }
  };

  const sandbox = statusQuery.data;
  const sandboxBusy = mutateMutation.isPending || syncMutation.isPending;

  return (
    <SafeAreaView
      testID="developer-tools-screen"
      className="flex-1 bg-slate-100 dark:bg-slate-950"
      edges={["top"]}
    >
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
        <View className="flex-row items-center flex-1">
          <PressableScale
            testID="dev-tools-back-button"
            onPress={() => router.back()}
            className="w-12 h-12 rounded-[12px] bg-slate-100 dark:bg-slate-800 items-center justify-center mr-3"
          >
            <ArrowLeft size={20} color={isDark ? "#f8fafc" : "#090d16"} />
          </PressableScale>
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="text-base font-bold text-slate-950 dark:text-slate-50">
                Developer Tools
              </Text>
              <View className="bg-brand-50 dark:bg-brand-950/70 px-2 py-0.5 rounded-[8px]">
                <Text className="font-mono text-[10px] font-bold text-brand-700 dark:text-brand-300">
                  TEAMLY (DEV)
                </Text>
              </View>
            </View>
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Offline Graph v1.0 &amp; Notification QA
            </Text>
          </View>
        </View>

        <PressableScale
          testID="dev-tools-refresh-button"
          onPress={() => {
            void statusQuery.refetch();
          }}
          className="w-12 h-12 rounded-[12px] bg-slate-100 dark:bg-slate-800 items-center justify-center"
        >
          <SpinningIcon spinning={statusQuery.isFetching}>
            <RefreshCw size={18} color={isDark ? "#94a3b8" : "#64748b"} />
          </SpinningIcon>
        </PressableScale>
      </View>

      <ScrollView
        className="flex-1 px-4 pt-4"
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: Microsoft Graph Education Sandbox */}
        <View
          testID="graph-sandbox-section"
          className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-5"
        >
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center flex-1 pr-2">
              <View className="w-10 h-10 rounded-[8px] bg-brand-50 dark:bg-brand-950/60 items-center justify-center">
                <Database size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
              </View>
              <View className="ml-3 flex-1">
                <Text className="text-base font-bold text-slate-950 dark:text-slate-50">
                  Microsoft Graph Education Sandbox
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Offline v1.0 university simulator
                </Text>
              </View>
            </View>

            <View
              testID="sandbox-status-pill"
              className={`px-2.5 py-1 rounded-[8px] ${
                sandboxDisabled
                  ? "bg-amber-50 dark:bg-amber-950/70"
                  : "bg-emerald-50 dark:bg-emerald-950/70"
              }`}
            >
              <Text
                className={`font-mono text-[10px] font-bold ${
                  sandboxDisabled
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {sandboxDisabled ? "DISABLED (403)" : "SANDBOX ACTIVE"}
              </Text>
            </View>
          </View>

          {sandbox ? (
            <View
              testID="sandbox-metrics-row"
              className="flex-row gap-2 mb-4"
            >
              <View className="flex-1 bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3">
                <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Classes
                </Text>
                <Text className="font-mono text-base font-bold text-slate-950 dark:text-slate-50 mt-0.5">
                  {sandbox.class_count}
                </Text>
              </View>
              <View className="flex-1 bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3">
                <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active
                </Text>
                <Text className="font-mono text-base font-bold text-slate-950 dark:text-slate-50 mt-0.5">
                  {sandbox.active_assignment_count}
                </Text>
              </View>
              <View className="flex-1 bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3">
                <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Revision
                </Text>
                <Text className="font-mono text-base font-bold text-slate-950 dark:text-slate-50 mt-0.5">
                  r{sandbox.revision}
                </Text>
              </View>
              <View className="flex-1 bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3">
                <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pool
                </Text>
                <Text className="font-mono text-base font-bold text-slate-950 dark:text-slate-50 mt-0.5">
                  {sandbox.remaining_pool_count}
                </Text>
              </View>
            </View>
          ) : null}

          {sandboxDisabled ? (
            <View
              testID="sandbox-disabled-notice"
              className="bg-amber-50 dark:bg-amber-950/60 rounded-[12px] p-3.5 mb-4"
            >
              <View className="flex-row items-center mb-1">
                <AlertTriangle size={15} color="#d97706" />
                <Text className="text-xs font-bold text-amber-900 dark:text-amber-200 ml-1.5">
                  Backend Sandbox Disabled (403)
                </Text>
              </View>
              <Text className="text-xs text-amber-800 dark:text-amber-300 leading-4">
                Set <Text className="font-mono">TEAMS_DEMO_FALLBACK=True</Text> in{" "}
                <Text className="font-mono">teamly/.env</Text> and restart the Django server, then tap Refresh.
              </Text>
            </View>
          ) : null}

          {/* Professor Actions */}
          <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Simulate Professor Action
          </Text>
          <View className="gap-2 mb-4">
            {SANDBOX_ACTION_BUTTONS.map((btn) => (
              <PressableScale
                key={btn.action}
                testID={btn.testID}
                disabled={sandboxBusy || sandboxDisabled}
                onPress={() => mutateMutation.mutate(btn.action)}
                className={`min-h-[48px] rounded-[12px] bg-slate-50 dark:bg-slate-800 px-4 py-3 justify-center ${
                  sandboxBusy || sandboxDisabled ? "opacity-60" : ""
                }`}
              >
                <Text className="text-xs font-bold text-slate-950 dark:text-slate-50">
                  {btn.label}
                </Text>
                <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {btn.subtitle}
                </Text>
              </PressableScale>
            ))}
          </View>

          {actionMessage ? (
            <AnimatedStatusBanner
              testID="sandbox-action-banner"
              transitionKey={actionMessage}
              className={`rounded-[12px] p-3 mb-4 ${
                actionIsError
                  ? "bg-rose-50 dark:bg-rose-950/60"
                  : "bg-slate-50 dark:bg-slate-800"
              }`}
            >
              <Text
                className={`text-xs leading-4 ${
                  actionIsError
                    ? "text-rose-700 dark:text-rose-200"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {actionMessage}
              </Text>
            </AnimatedStatusBanner>
          ) : null}

          {/* Primary 1-tap Sync CTA */}
          <PressableScale
            testID="sandbox-run-sync"
            disabled={sandboxBusy || sandboxDisabled}
            onPress={() => syncMutation.mutate()}
            className={`min-h-[48px] rounded-[12px] bg-brand-600 px-5 flex-row items-center justify-center mb-3 ${
              sandboxBusy || sandboxDisabled ? "opacity-60" : ""
            }`}
          >
            <SpinningIcon spinning={syncMutation.isPending}>
              <RefreshCw size={16} color="#ffffff" />
            </SpinningIcon>
            <Text className="text-sm font-bold text-white ml-2">
              {syncMutation.isPending ? "Syncing..." : "Run Graph Sync Now"}
            </Text>
          </PressableScale>

          {syncReport ? (
            <AnimatedStatusBanner
              testID="sandbox-sync-report-banner"
              transitionKey={`${syncReport.result}:${syncReport.message}`}
              className="bg-emerald-50 dark:bg-emerald-950/60 rounded-[12px] p-3.5 mb-3"
            >
              <Text className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                Sync Report · {syncReport.result}
              </Text>
              <Text className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300 mt-1">
                +{syncReport.created_count} new · {syncReport.updated_count} updated ·{" "}
                {syncReport.unchanged_count} unchanged
              </Text>
              <Text className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                {syncReport.message}
              </Text>
              <PressableScale
                testID="sandbox-open-diagnostics"
                onPress={() => router.push("/sync/history")}
                className="min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 px-4 mt-2.5 flex-row items-center justify-between"
              >
                <Text className="text-xs font-bold text-slate-950 dark:text-slate-50">
                  View Sync Diagnostics
                </Text>
                <ChevronRight size={16} color={isDark ? "#94a3b8" : "#64748b"} />
              </PressableScale>
            </AnimatedStatusBanner>
          ) : null}

          <PressableScale
            testID="sandbox-action-reset"
            disabled={sandboxBusy || sandboxDisabled}
            onPress={handleConfirmReset}
            className={`min-h-[48px] rounded-[12px] bg-slate-100 dark:bg-slate-800 px-4 flex-row items-center justify-center ${
              sandboxBusy || sandboxDisabled ? "opacity-60" : ""
            }`}
          >
            <RotateCcw size={15} color={isDark ? "#cbd5e1" : "#334155"} />
            <Text className="text-xs font-bold text-slate-700 dark:text-slate-200 ml-2">
              Reset Sandbox State
            </Text>
          </PressableScale>
        </View>

        {/* Section 2: Android Notification Capture Simulator */}
        <View
          testID="notif-capture-dev-harness"
          className="bg-white dark:bg-slate-900 rounded-[16px] p-5"
        >
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center flex-1 pr-2">
              <View className="w-10 h-10 rounded-[8px] bg-sky-50 dark:bg-sky-950/60 items-center justify-center">
                <BellRing size={18} color={isDark ? "#38bdf8" : "#0284c7"} />
              </View>
              <View className="ml-3 flex-1">
                <Text className="text-base font-bold text-slate-950 dark:text-slate-50">
                  Android Notification Capture Simulator
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Student Direct Mode ingest &amp; filter QA
                </Text>
              </View>
            </View>
            <View className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-[8px]">
              <FlaskConical size={14} color={isDark ? "#60a5fa" : "#2563eb"} />
            </View>
          </View>

          <View className="gap-2">
            {NOTIF_SIMULATION_BUTTONS.map((btn) => (
              <PressableScale
                key={btn.scenario}
                testID={btn.testID}
                disabled={simBusy}
                onPress={() => {
                  void handleSimulateNotif(btn.scenario);
                }}
                className={`min-h-[48px] rounded-[12px] bg-slate-50 dark:bg-slate-800 px-4 justify-center ${
                  simBusy ? "opacity-70" : ""
                }`}
              >
                <Text className="text-xs font-bold text-slate-950 dark:text-slate-50">
                  {btn.label}
                </Text>
              </PressableScale>
            ))}
          </View>

          {simResult ? (
            <AnimatedStatusBanner
              testID="dev-sim-result-banner"
              transitionKey={`${simResult.scenario}:${simResult.outcome}:${simResult.message}`}
              className="bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3 mt-3"
            >
              <Text className="text-xs text-slate-700 dark:text-slate-200 leading-4">
                {simResult.message}
              </Text>
            </AnimatedStatusBanner>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
