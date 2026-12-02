import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Switch, Text, View } from "react-native";
import {
  BatteryCharging,
  BellRing,
  ExternalLink,
  FlaskConical,
  Info,
  ShieldCheck,
} from "lucide-react-native";
import { AnimatedStatusBanner } from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import {
  isDevNotificationSimulationAllowed,
  simulateTeamsNotificationCapture,
  type DevSimulationResult,
  type DevSimulationScenario,
} from "@/services/notificationCaptureDevHarness";
import {
  drainAndFlushPendingNotifications,
  getNotificationCaptureSnapshot,
  isPostNotificationsGranted,
  openNotificationAccessSettings,
  requestPostNotificationsPermission,
  setCaptureEnabled,
  subscribePendingCount,
  type NotificationCaptureSnapshot,
  type NotificationCaptureStatus,
} from "@/services/notificationCaptureService";

interface NotificationCaptureCardProps {
  isDark: boolean;
}

const STATUS_PILL_STYLES: Record<
  NotificationCaptureStatus,
  { bg: string; text: string; dot: string; label: string }
> = {
  active: {
    bg: "bg-emerald-50 dark:bg-emerald-950/70",
    text: "text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
    label: "ACTIVE",
  },
  paused: {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
    dot: "bg-slate-400",
    label: "PAUSED",
  },
  access_needed: {
    bg: "bg-amber-50 dark:bg-amber-950/70",
    text: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
    label: "ACCESS NEEDED",
  },
  unavailable: {
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
    dot: "bg-slate-400",
    label: "UNAVAILABLE",
  },
};

const DEV_SIMULATION_BUTTONS: {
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

export function NotificationCaptureCard({ isDark }: NotificationCaptureCardProps) {
  const [snapshot, setSnapshot] = useState<NotificationCaptureSnapshot>(() =>
    getNotificationCaptureSnapshot()
  );
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<DevSimulationResult | null>(null);
  const [osAlertsBlocked, setOsAlertsBlocked] = useState(false);
  const hasAutoPromptedRef = useRef(false);
  const showDevHarness = isDevNotificationSimulationAllowed();

  const refreshSnapshot = useCallback(() => {
    setSnapshot(getNotificationCaptureSnapshot());
  }, []);

  const syncOsAlertPermission = useCallback(async (autoPrompt: boolean) => {
    const current = getNotificationCaptureSnapshot();
    if (!current.supported || !current.permissionGranted || !current.captureEnabled) {
      return;
    }

    const granted = await isPostNotificationsGranted();
    if (!granted && autoPrompt && !hasAutoPromptedRef.current) {
      hasAutoPromptedRef.current = true;
      const prompted = await requestPostNotificationsPermission();
      setOsAlertsBlocked(!prompted);
      return;
    }

    setOsAlertsBlocked(!granted);
  }, []);

  useEffect(() => {
    void syncOsAlertPermission(true);

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        refreshSnapshot();
        void syncOsAlertPermission(false);
      }
    });
    const unsubscribePending = subscribePendingCount(() => {
      refreshSnapshot();
    });
    return () => {
      appStateSub?.remove();
      unsubscribePending();
    };
  }, [refreshSnapshot, syncOsAlertPermission]);

  const statusPill = STATUS_PILL_STYLES[snapshot.status];

  const handleOpenSettings = () => {
    void openNotificationAccessSettings();
  };

  const handleToggleCapture = (nextEnabled: boolean) => {
    setCaptureEnabled(nextEnabled);
    refreshSnapshot();
    if (nextEnabled) {
      hasAutoPromptedRef.current = true;
      void requestPostNotificationsPermission().then((granted) => {
        setOsAlertsBlocked(!granted);
      });
      void drainAndFlushPendingNotifications();
    } else {
      setOsAlertsBlocked(false);
    }
  };

  const handleAllowOsAlerts = async () => {
    const granted = await requestPostNotificationsPermission();
    setOsAlertsBlocked(!granted);
    if (!granted) {
      await Linking.openSettings().catch(() => {});
    }
  };

  const handleSimulate = async (scenario: DevSimulationScenario) => {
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
      refreshSnapshot();
      setSimBusy(false);
    }
  };

  return (
    <View
      testID="notification-capture-card"
      className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-5"
    >
      {/* Header */}
      <View className="flex-row items-center justify-between mb-2">
        <View className="flex-row items-center flex-1 pr-2">
          <View className="w-10 h-10 rounded-[8px] bg-sky-50 dark:bg-sky-950/60 items-center justify-center">
            <BellRing size={18} color={isDark ? "#38bdf8" : "#0284c7"} />
          </View>
          <View className="ml-3 flex-1">
            <Text className="text-base font-bold text-slate-950 dark:text-slate-50">
              Notification Capture
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Student Direct Mode · No IT consent
            </Text>
          </View>
        </View>
        <View
          testID="notif-capture-status-pill"
          className={`flex-row items-center px-2.5 py-1 rounded-[8px] ${statusPill.bg}`}
        >
          <View className={`w-1.5 h-1.5 rounded-full mr-1.5 ${statusPill.dot}`} />
          <Text
            className={`font-mono text-[11px] font-semibold ${statusPill.text}`}
          >
            {statusPill.label}
          </Text>
        </View>
      </View>

      {!snapshot.supported ? (
        <View
          testID="notif-capture-unsupported-note"
          className="bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3.5 mt-2 flex-row items-start"
        >
          <Info size={16} color={isDark ? "#94a3b8" : "#64748b"} />
          <Text className="text-xs text-slate-600 dark:text-slate-300 ml-2.5 flex-1 leading-5">
            {Platform.OS === "android"
              ? "Notification Capture requires a Teamly Android native build (development, preview, or release) and is unavailable inside Expo Go."
              : "Notification Capture uses Android's Notification Access API and is unavailable on this platform. Use Institutional Microsoft Graph Sync or manual entry."}
          </Text>
        </View>
      ) : (
        <>
          {/* Privacy Disclosure */}
          <View
            testID="notif-capture-privacy-disclosure"
            className="bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3.5 mt-2 mb-3"
          >
            <View className="flex-row items-center mb-1.5">
              <ShieldCheck size={14} color={isDark ? "#38bdf8" : "#0284c7"} />
              <Text className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 ml-1.5">
                On-Device Privacy Filter
              </Text>
            </View>
            <Text className="text-xs text-slate-600 dark:text-slate-300 leading-5">
              Reads strictly com.microsoft.teams assignment notifications. Private
              Teams chats, calls, mentions, and all other apps are discarded
              on-device before storage or sync.
            </Text>
          </View>

          {/* Live Permission Row */}
          <View className="flex-row items-center justify-between px-1 mb-2.5">
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Android Notification Access
            </Text>
            <Text
              className={`font-mono text-xs font-semibold ${
                snapshot.permissionGranted
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {snapshot.permissionGranted ? "Granted" : "Not Granted"}
            </Text>
          </View>

          {/* 1-Tap Android Notification Access Settings CTA */}
          <PressableScale
            testID="notif-capture-settings-button"
            onPress={handleOpenSettings}
            containerClassName="mb-3"
            className={`min-h-[48px] rounded-[12px] px-5 flex-row items-center justify-center ${
              snapshot.permissionGranted
                ? "bg-slate-100 dark:bg-slate-800"
                : "bg-brand-600"
            }`}
          >
            <ExternalLink
              size={16}
              color={
                snapshot.permissionGranted
                  ? isDark
                    ? "#f8fafc"
                    : "#090d16"
                  : "#ffffff"
              }
            />
            <Text
              className={`text-sm font-semibold ml-2 ${
                snapshot.permissionGranted
                  ? "text-slate-900 dark:text-slate-100"
                  : "text-white"
              }`}
            >
              {snapshot.permissionGranted
                ? "Manage Notification Access"
                : "Open Notification Access Settings"}
            </Text>
          </PressableScale>

          {/* Capture Enable / Disable Toggle */}
          <View className="min-h-[48px] rounded-[12px] bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 flex-row items-center justify-between">
            <View className="flex-1 mr-3">
              <Text className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Capture Teams Assignments
              </Text>
              <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {snapshot.permissionGranted
                  ? "Auto-queues newly posted assignments"
                  : "Grant Notification Access above first"}
              </Text>
            </View>
            <Switch
              testID="notif-capture-toggle"
              value={snapshot.captureEnabled}
              disabled={!snapshot.permissionGranted}
              onValueChange={handleToggleCapture}
              trackColor={{ false: "#cbd5e1", true: "#2563eb" }}
              thumbColor="#ffffff"
            />
          </View>

          {snapshot.pendingCount > 0 ? (
            <View className="mt-2.5 px-1 flex-row items-center justify-between">
              <Text className="text-xs text-slate-500 dark:text-slate-400">
                Offline Pending Queue
              </Text>
              <Text className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                {snapshot.pendingCount} queued
              </Text>
            </View>
          ) : null}

          {snapshot.permissionGranted && snapshot.captureEnabled && osAlertsBlocked ? (
            <View
              testID="notif-capture-os-alerts-blocked"
              className="bg-amber-50 dark:bg-amber-950/60 rounded-[12px] p-3.5 mt-3"
            >
              <Text className="text-xs font-semibold text-amber-900 dark:text-amber-200 mb-1">
                Heads-Up OS Alerts Blocked
              </Text>
              <Text className="text-[11px] text-amber-800 dark:text-amber-300 leading-4 mb-2.5">
                Background capture still queues assignments, but Android notification permission is off so pop-up banners won&apos;t appear outside Teamly.
              </Text>
              <PressableScale
                testID="notif-capture-allow-os-alerts"
                onPress={() => {
                  void handleAllowOsAlerts();
                }}
                className="min-h-[48px] rounded-[12px] bg-amber-500 px-4 items-center justify-center"
              >
                <Text className="text-xs font-semibold text-white">
                  Allow Heads-Up Alerts
                </Text>
              </PressableScale>
            </View>
          ) : null}

          {/* OEM Battery Tip + Honest Scope Notes */}
          <View
            testID="notif-capture-scope-notes"
            className="bg-slate-50 dark:bg-slate-800/70 rounded-[12px] p-3.5 mt-3 gap-2.5"
          >
            <View className="flex-row items-start">
              <BatteryCharging
                size={15}
                color={isDark ? "#94a3b8" : "#64748b"}
              />
              <Text className="text-[11px] text-slate-600 dark:text-slate-300 ml-2 flex-1 leading-4">
                OEM Battery Tip: On Samsung, Xiaomi, Oppo, Vivo, or Realme
                devices, set Teamly battery usage to Unrestricted so Android
                keeps notification capture alive.
              </Text>
            </View>
            <View className="flex-row items-start">
              <Info size={15} color={isDark ? "#94a3b8" : "#64748b"} />
              <Text className="text-[11px] text-slate-600 dark:text-slate-300 ml-2 flex-1 leading-4">
                Capture is forward-only and preview-only (no past backfill or
                attachments). Open Microsoft Teams for full instructions.
              </Text>
            </View>
          </View>

          {showDevHarness ? (
            <View
              testID="notif-capture-dev-harness"
              className="bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3.5 mt-3"
            >
              <View className="flex-row items-center justify-between mb-2.5">
                <View className="flex-row items-center">
                  <FlaskConical
                    size={14}
                    color={isDark ? "#60a5fa" : "#2563eb"}
                  />
                  <Text className="font-mono text-[10px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 ml-1.5">
                    Dev Simulation Harness
                  </Text>
                </View>
                <View className="bg-brand-50 dark:bg-brand-950/60 px-2 py-0.5 rounded-[8px]">
                  <Text className="font-mono text-[10px] font-semibold text-brand-700 dark:text-brand-300">
                    TEAMLY (DEV)
                  </Text>
                </View>
              </View>

              <View className="gap-2">
                {DEV_SIMULATION_BUTTONS.map((btn) => (
                  <PressableScale
                    key={btn.scenario}
                    testID={btn.testID}
                    disabled={simBusy}
                    onPress={() => {
                      void handleSimulate(btn.scenario);
                    }}
                    className={`min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 px-4 justify-center ${
                      simBusy ? "opacity-70" : ""
                    }`}
                  >
                    <Text className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {btn.label}
                    </Text>
                  </PressableScale>
                ))}
              </View>

              {simResult ? (
                <AnimatedStatusBanner
                  testID="dev-sim-result-banner"
                  transitionKey={`${simResult.scenario}:${simResult.outcome}:${simResult.message}`}
                  className="bg-white dark:bg-slate-900 rounded-[12px] p-3 mt-2.5"
                >
                  <Text className="text-xs text-slate-700 dark:text-slate-200 leading-4">
                    {simResult.message}
                  </Text>
                </AnimatedStatusBanner>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
