import React, { useState } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import {
  AlertTriangle,
  ChevronRight,
  Link2,
  Share2,
  Unlink,
} from "lucide-react-native";
import {
  AnimatedStatusBanner,
  PressableRow,
} from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import {
  connectMicrosoftAccount,
  disconnectMicrosoftAccount,
  mapMicrosoftOAuthError,
  MicrosoftAccountStatus,
} from "@/services/microsoftAuthService";

interface MicrosoftAccountCardProps {
  account?: MicrosoftAccountStatus;
  isDark: boolean;
  onStatusChanged: () => void;
  onOpenDiagnostics: () => void;
}

function formatConnectedDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function extractApiErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "response" in err) {
    const response = (
      err as {
        response?: { data?: { error_code?: string; detail?: string } };
      }
    ).response;
    if (response?.data) {
      return mapMicrosoftOAuthError(
        response.data.error_code,
        response.data.detail
      );
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return mapMicrosoftOAuthError();
}

export function MicrosoftAccountCard({
  account,
  isDark,
  onStatusChanged,
  onOpenDiagnostics,
}: MicrosoftAccountCardProps) {
  const [busyAction, setBusyAction] = useState<"connect" | "disconnect" | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isConnected = Boolean(account?.is_connected);
  const needsReconnect = Boolean(account?.needs_reconnect);

  const statusPill = isConnected
    ? needsReconnect
      ? {
          bg: "bg-amber-50 dark:bg-amber-950/70",
          text: "text-amber-700 dark:text-amber-300",
          dot: "bg-amber-500",
          label: "RECONNECT",
        }
      : {
          bg: "bg-emerald-50 dark:bg-emerald-950/70",
          text: "text-emerald-700 dark:text-emerald-300",
          dot: "bg-emerald-500",
          label: "CONNECTED",
        }
    : {
        bg: "bg-slate-100 dark:bg-slate-800",
        text: "text-slate-600 dark:text-slate-300",
        dot: "bg-slate-400",
        label: "NOT CONNECTED",
      };

  const handleConnect = async () => {
    setErrorMessage(null);
    setBusyAction("connect");
    try {
      const result = await connectMicrosoftAccount();
      if (result.status === "connected") {
        onStatusChanged();
      }
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const executeDisconnect = async () => {
    setErrorMessage(null);
    setBusyAction("disconnect");
    try {
      await disconnectMicrosoftAccount();
      onStatusChanged();
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectPress = () => {
    Alert.alert(
      "Disconnect Microsoft Account",
      "Your stored Microsoft OAuth tokens will be wiped immediately. Already-synced assignments, subtasks, and notes stay intact.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: () => {
            void executeDisconnect();
          },
        },
      ]
    );
  };

  return (
    <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-5">
      <View className="flex-row items-center justify-between mb-2">
        <View className="flex-row items-center flex-1 pr-2">
          <View className="w-10 h-10 rounded-[10px] bg-brand-50 dark:bg-slate-800 items-center justify-center">
            <Share2 size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
          </View>
          <View className="ml-3 flex-1">
            <Text className="text-base font-bold text-slate-950 dark:text-slate-50">
              Microsoft Teams Education
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isConnected
                ? "Read-only Teams Education sync"
                : "Syncs classes & assignments automatically"}
            </Text>
          </View>
        </View>
        <View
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

      {isConnected && needsReconnect ? (
        <AnimatedStatusBanner
          transitionKey="ms-needs-reconnect"
          className="bg-rose-50 dark:bg-rose-950/60 rounded-[12px] p-3.5 mt-2 mb-3 flex-row items-start"
        >
          <AlertTriangle size={16} color="#e11d48" />
          <Text className="text-xs text-rose-700 dark:text-rose-200 ml-2.5 flex-1 leading-4">
            Your Microsoft session expired or was revoked. Reconnect your school
            account to resume live Teams synchronization.
          </Text>
        </AnimatedStatusBanner>
      ) : null}

      {isConnected ? (
        <View className="bg-slate-50 dark:bg-slate-800 rounded-[12px] p-3.5 mt-2 mb-3.5">
          <View className="flex-row items-center justify-between mb-1.5">
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Tenant ID
            </Text>
            <Text
              selectable
              className="font-mono text-xs text-slate-900 dark:text-slate-100"
              numberOfLines={1}
            >
              {account?.tenant_id || "—"}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text className="text-xs text-slate-500 dark:text-slate-400">
              Linked
            </Text>
            <Text className="font-mono text-xs text-slate-900 dark:text-slate-100">
              {formatConnectedDate(account?.connected_at)}
            </Text>
          </View>
        </View>
      ) : (
        <Text className="text-xs text-slate-500 dark:text-slate-400 leading-5 mt-2 mb-3.5">
          Link your Microsoft 365 Education account via OAuth2 PKCE with
          read-only assignment permissions. Requires school IT admin consent on
          your campus tenant.
        </Text>
      )}

      {errorMessage ? (
        <AnimatedStatusBanner
          testID="microsoft-oauth-error-banner"
          transitionKey={errorMessage}
          className="bg-rose-50 dark:bg-rose-950/60 rounded-[12px] p-3.5 mb-3.5"
        >
          <Text className="text-xs text-rose-700 dark:text-rose-200 leading-4">
            {errorMessage}
          </Text>
        </AnimatedStatusBanner>
      ) : null}

      {!isConnected || needsReconnect ? (
        <PressableScale
          testID="microsoft-connect-button"
          disabled={busyAction !== null}
          onPress={() => {
            void handleConnect();
          }}
          containerClassName="mb-2.5"
          className={`min-h-[48px] rounded-[12px] bg-brand-600 px-5 flex-row items-center justify-center ${
            busyAction !== null ? "opacity-75" : ""
          }`}
        >
          {busyAction === "connect" ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <>
              <Link2 size={16} color="#ffffff" />
              <Text className="text-base font-semibold text-white ml-2">
                {needsReconnect
                  ? "Reconnect Microsoft Account"
                  : "Connect Microsoft Account"}
              </Text>
            </>
          )}
        </PressableScale>
      ) : null}

      {isConnected ? (
        <PressableScale
          testID="microsoft-disconnect-button"
          disabled={busyAction !== null}
          onPress={handleDisconnectPress}
          containerClassName="mb-2.5"
          className={`min-h-[48px] rounded-[12px] bg-slate-100 dark:bg-slate-800 px-5 flex-row items-center justify-center ${
            busyAction !== null ? "opacity-75" : ""
          }`}
        >
          {busyAction === "disconnect" ? (
            <ActivityIndicator
              size="small"
              color={isDark ? "#f8fafc" : "#090d16"}
            />
          ) : (
            <>
              <Unlink size={16} color={isDark ? "#f8fafc" : "#090d16"} />
              <Text className="text-sm font-semibold text-slate-900 dark:text-slate-100 ml-2">
                Disconnect Microsoft Account
              </Text>
            </>
          )}
        </PressableScale>
      ) : null}

      <PressableRow
        testID="microsoft-diagnostics-link"
        onPress={onOpenDiagnostics}
        containerClassName="mt-1"
        className="min-h-[48px] rounded-[12px] bg-slate-50 dark:bg-slate-800/70 px-4 flex-row items-center justify-between"
      >
        <Text className="text-xs font-bold text-brand-600 dark:text-brand-400">
          View Sync Diagnostics & Event Stream
        </Text>
        <ChevronRight size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
      </PressableRow>
    </View>
  );
}
