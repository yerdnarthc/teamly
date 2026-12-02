import { AppState, type AppStateStatus } from "react-native";
import * as SecureStore from "expo-secure-store";
import { onlineManager } from "@tanstack/react-query";

import {
  addNotificationCapturedListener,
  drainPendingNotifications,
  isCaptureEnabled,
  isNotificationAccessGranted,
  isSupported,
  openNotificationAccessSettings,
  setCaptureEnabled,
  type CapturedTeamsNotification,
} from "../../modules/teams-notification-capture";
import { apiClient } from "./apiClient";
import { queryClient } from "./queryClient";

const PENDING_QUEUE_STORAGE_KEY = "teamly_pending_notif_capture_queue";
const MAX_PENDING_QUEUE_SIZE = 25;
const INGEST_ENDPOINT = "/sync/notifications/ingest/";

export type NotificationCaptureStatus =
  | "active"
  | "paused"
  | "access_needed"
  | "unavailable";

export interface NotificationCaptureSnapshot {
  supported: boolean;
  permissionGranted: boolean;
  captureEnabled: boolean;
  status: NotificationCaptureStatus;
  pendingCount: number;
}

export interface NotificationIngestPayload {
  notification_key: string;
  posted_at: number;
  title: string;
  body: string;
  sub_text: string;
  channel_id: string;
  package_name: string;
}

let pendingQueue: CapturedTeamsNotification[] = [];
let hasHydratedQueue = false;
let flushInFlight: Promise<void> | null = null;
let flushQueued = false;
const pendingCountListeners = new Set<(count: number) => void>();

function notifyPendingCount(): void {
  const count = pendingQueue.length;
  pendingCountListeners.forEach((listener) => listener(count));
}

function mergeIntoQueue(items: CapturedTeamsNotification[]): void {
  if (items.length === 0) return;
  const seen = new Set(pendingQueue.map((item) => item.id));
  const additions: CapturedTeamsNotification[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    additions.push(item);
  }
  if (additions.length === 0) return;
  const combined = [...pendingQueue, ...additions];
  pendingQueue =
    combined.length > MAX_PENDING_QUEUE_SIZE
      ? combined.slice(combined.length - MAX_PENDING_QUEUE_SIZE)
      : combined;
}

async function hydratePendingQueue(): Promise<void> {
  if (hasHydratedQueue) return;
  hasHydratedQueue = true;
  try {
    const raw = await SecureStore.getItemAsync(PENDING_QUEUE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      mergeIntoQueue(
        parsed.filter(
          (entry): entry is CapturedTeamsNotification =>
            Boolean(entry && typeof entry === "object" && "id" in entry)
        )
      );
      notifyPendingCount();
    }
  } catch {
    // Degrade cleanly to in-memory queue if SecureStore is unavailable
  }
}

async function persistPendingQueue(): Promise<void> {
  try {
    if (pendingQueue.length === 0) {
      await SecureStore.deleteItemAsync(PENDING_QUEUE_STORAGE_KEY);
      return;
    }
    await SecureStore.setItemAsync(
      PENDING_QUEUE_STORAGE_KEY,
      JSON.stringify(pendingQueue)
    );
  } catch {
    // Ignore SecureStore write/delete errors so in-memory queue stays non-blocking
  }
}

function getHttpStatus(error: unknown): number | null {
  if (error && typeof error === "object" && "response" in error) {
    const response = (error as { response?: { status?: unknown } }).response;
    if (typeof response?.status === "number") {
      return response.status;
    }
  }
  return null;
}

function invalidateCapturedAssignmentCaches(): void {
  void queryClient.invalidateQueries({ queryKey: ["assignments"] });
  void queryClient.invalidateQueries({ queryKey: ["workload-metrics"] });
  void queryClient.invalidateQueries({ queryKey: ["subjects"] });
  void queryClient.invalidateQueries({ queryKey: ["academic-terms"] });
  void queryClient.invalidateQueries({ queryKey: ["ai-workspace"] });
  void queryClient.invalidateQueries({ queryKey: ["sync-history"] });
}

export function mapCapturedNotificationToIngestPayload(
  item: CapturedTeamsNotification
): NotificationIngestPayload {
  return {
    notification_key: item.id,
    posted_at: item.postedAt,
    title: item.title,
    body: item.text,
    sub_text: item.subText ?? "",
    channel_id: item.channelId ?? "",
    package_name: item.packageName,
  };
}

export function getNotificationCaptureSnapshot(): NotificationCaptureSnapshot {
  const supported = isSupported();
  if (!supported) {
    return {
      supported: false,
      permissionGranted: false,
      captureEnabled: false,
      status: "unavailable",
      pendingCount: pendingQueue.length,
    };
  }
  const permissionGranted = isNotificationAccessGranted();
  const captureEnabled = isCaptureEnabled();
  const status: NotificationCaptureStatus = !permissionGranted
    ? "access_needed"
    : captureEnabled
    ? "active"
    : "paused";

  return {
    supported: true,
    permissionGranted,
    captureEnabled,
    status,
    pendingCount: pendingQueue.length,
  };
}

export function subscribePendingCount(
  listener: (count: number) => void
): () => void {
  pendingCountListeners.add(listener);
  return () => {
    pendingCountListeners.delete(listener);
  };
}

export { openNotificationAccessSettings, setCaptureEnabled };

async function runDrainAndFlush(): Promise<void> {
  await hydratePendingQueue();

  if (isSupported()) {
    try {
      const nativePending = await drainPendingNotifications();
      mergeIntoQueue(nativePending);
    } catch {
      // Keep existing local queue if native drain fails
    }
  }

  if (pendingQueue.length === 0) {
    notifyPendingCount();
    return;
  }

  await persistPendingQueue();
  notifyPendingCount();

  const remaining: CapturedTeamsNotification[] = [];
  let shouldInvalidate = false;
  let stopForBackoff = false;

  for (let i = 0; i < pendingQueue.length; i += 1) {
    const item = pendingQueue[i];
    if (stopForBackoff) {
      remaining.push(item);
      continue;
    }

    try {
      const response = await apiClient.post<{ status?: string }>(
        INGEST_ENDPOINT,
        mapCapturedNotificationToIngestPayload(item)
      );
      const outcome = response.data?.status;
      if (outcome === "created" || outcome === "updated") {
        shouldInvalidate = true;
      }
    } catch (err) {
      const status = getHttpStatus(err);
      if (status === 400 || status === 422) {
        // Drop malformed/non-assignment poison payloads rather than retrying endlessly
        continue;
      }
      remaining.push(item);
      stopForBackoff = true;
    }
  }

  pendingQueue = remaining;
  await persistPendingQueue();
  notifyPendingCount();

  if (shouldInvalidate) {
    invalidateCapturedAssignmentCaches();
  }
}

export function drainAndFlushPendingNotifications(): Promise<void> {
  if (flushInFlight) {
    flushQueued = true;
    return flushInFlight;
  }

  flushInFlight = (async () => {
    try {
      do {
        flushQueued = false;
        await runDrainAndFlush();
      } while (flushQueued);
    } finally {
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

export function enqueueAndFlushNotification(
  item: CapturedTeamsNotification
): Promise<void> {
  mergeIntoQueue([item]);
  notifyPendingCount();
  return drainAndFlushPendingNotifications();
}

export async function clearPendingNotificationQueue(): Promise<void> {
  if (isSupported()) {
    await drainPendingNotifications().catch(() => []);
  }
  pendingQueue = [];
  hasHydratedQueue = true;
  flushQueued = false;
  await SecureStore.deleteItemAsync(PENDING_QUEUE_STORAGE_KEY).catch(() => {});
  notifyPendingCount();
}

export function startNotificationCaptureBridge(): () => void {
  if (!isSupported()) {
    return () => {};
  }

  void drainAndFlushPendingNotifications();

  const nativeSub = addNotificationCapturedListener((notification) => {
    void enqueueAndFlushNotification(notification);
  });

  const appStateSub = AppState.addEventListener(
    "change",
    (nextState: AppStateStatus) => {
      if (nextState === "active") {
        void drainAndFlushPendingNotifications();
      }
    }
  );

  const unsubscribeOnline = onlineManager.subscribe((isOnline) => {
    if (isOnline) {
      void drainAndFlushPendingNotifications();
    }
  });

  const interceptorId = apiClient.interceptors.response.use(
    (response) => {
      if (
        pendingQueue.length > 0 &&
        !String(response.config?.url ?? "").includes(INGEST_ENDPOINT)
      ) {
        void drainAndFlushPendingNotifications();
      }
      return response;
    },
    (error) => Promise.reject(error)
  );

  return () => {
    nativeSub.remove();
    appStateSub.remove();
    unsubscribeOnline();
    apiClient.interceptors.response.eject(interceptorId);
  };
}

export function resetNotificationCaptureServiceForTests(): void {
  pendingQueue = [];
  hasHydratedQueue = false;
  flushInFlight = null;
  flushQueued = false;
  pendingCountListeners.clear();
}
