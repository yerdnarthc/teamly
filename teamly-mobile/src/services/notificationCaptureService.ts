import {
  AppState,
  PermissionsAndroid,
  Platform,
  type AppStateStatus,
} from "react-native";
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
import { useCaptureToastStore } from "../stores/captureToastStore";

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

export interface NotificationFlushSummary {
  created: number;
  updated: number;
  deduplicated: number;
  ignoredGraph: number;
  dropped: number;
  queued: number;
}

export interface NotificationIngestResponse {
  status?: string;
  assignment_id?: number | null;
  subject_name?: string | null;
  title?: string | null;
  due_at?: string | null;
}

function emptyFlushSummary(queued: number = 0): NotificationFlushSummary {
  return {
    created: 0,
    updated: 0,
    deduplicated: 0,
    ignoredGraph: 0,
    dropped: 0,
    queued,
  };
}

let pendingQueue: CapturedTeamsNotification[] = [];
let hasHydratedQueue = false;
let flushInFlight: Promise<NotificationFlushSummary> | null = null;
let flushQueued = false;
let sessionGeneration = 0;
let lastFlushAttemptAt = 0;
const INTERCEPTOR_FLUSH_COOLDOWN_MS = 15_000;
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

function getAndroidPostNotificationsPermission(): string | null {
  if (Platform.OS !== "android") {
    return null;
  }

  const apiLevel =
    typeof Platform.Version === "number"
      ? Platform.Version
      : Number(Platform.Version);
  if (Number.isNaN(apiLevel) || apiLevel < 33) {
    return null;
  }

  return (
    PermissionsAndroid.PERMISSIONS?.POST_NOTIFICATIONS ??
    "android.permission.POST_NOTIFICATIONS"
  );
}

export async function isPostNotificationsGranted(): Promise<boolean> {
  const permission = getAndroidPostNotificationsPermission();
  if (!permission) {
    return true;
  }

  try {
    return await PermissionsAndroid.check(
      permission as Parameters<typeof PermissionsAndroid.check>[0]
    );
  } catch {
    return false;
  }
}

export async function requestPostNotificationsPermission(): Promise<boolean> {
  const permission = getAndroidPostNotificationsPermission();
  if (!permission) {
    return true;
  }

  try {
    const typedPermission = permission as Parameters<
      typeof PermissionsAndroid.request
    >[0];
    const alreadyGranted = await PermissionsAndroid.check(typedPermission);
    if (alreadyGranted) {
      return true;
    }
    const result = await PermissionsAndroid.request(typedPermission);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

async function runDrainAndFlush(): Promise<NotificationFlushSummary> {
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
    return emptyFlushSummary(0);
  }

  await persistPendingQueue();
  notifyPendingCount();

  const gen = sessionGeneration;
  lastFlushAttemptAt = Date.now();
  const batch = pendingQueue.slice();
  const processedIds = new Set<string>();
  const summary = emptyFlushSummary(0);
  let shouldInvalidate = false;
  let stopForBackoff = false;

  for (let i = 0; i < batch.length; i += 1) {
    if (gen !== sessionGeneration) {
      return emptyFlushSummary(0);
    }
    const item = batch[i];
    if (stopForBackoff) {
      continue;
    }

    try {
      const response = await apiClient.post<NotificationIngestResponse>(
        INGEST_ENDPOINT,
        mapCapturedNotificationToIngestPayload(item)
      );
      if (gen !== sessionGeneration) {
        return emptyFlushSummary(0);
      }
      processedIds.add(item.id);
      const outcome = response.data?.status;
      if (outcome === "created" || outcome === "updated") {
        if (outcome === "created") {
          summary.created += 1;
        } else {
          summary.updated += 1;
        }
        shouldInvalidate = true;
        useCaptureToastStore.getState().enqueue({
          kind: outcome,
          assignmentId: response.data?.assignment_id ?? null,
          title: response.data?.title || item.title,
          subjectName: response.data?.subject_name ?? null,
          dueAt: response.data?.due_at ?? null,
        });
      } else if (outcome === "ignored_graph_precedence") {
        summary.ignoredGraph += 1;
      } else {
        summary.deduplicated += 1;
      }
    } catch (err) {
      const status = getHttpStatus(err);
      if (status === 400 || status === 422) {
        // Drop malformed/non-assignment poison payloads rather than retrying endlessly
        processedIds.add(item.id);
        summary.dropped += 1;
        continue;
      }
      stopForBackoff = true;
    }
  }

  if (gen !== sessionGeneration) {
    return emptyFlushSummary(0);
  }

  pendingQueue = pendingQueue.filter((item) => !processedIds.has(item.id));
  summary.queued = pendingQueue.length;
  await persistPendingQueue();
  notifyPendingCount();

  if (shouldInvalidate) {
    invalidateCapturedAssignmentCaches();
  }
  return summary;
}

export function drainAndFlushPendingNotifications(): Promise<NotificationFlushSummary> {
  if (flushInFlight) {
    flushQueued = true;
    return flushInFlight;
  }

  flushInFlight = (async () => {
    const total = emptyFlushSummary(0);
    try {
      do {
        flushQueued = false;
        const pass = await runDrainAndFlush();
        total.created += pass.created;
        total.updated += pass.updated;
        total.deduplicated += pass.deduplicated;
        total.ignoredGraph += pass.ignoredGraph;
        total.dropped += pass.dropped;
        total.queued = pass.queued;
      } while (flushQueued);
      return total;
    } finally {
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

export function enqueueAndFlushNotification(
  item: CapturedTeamsNotification
): Promise<NotificationFlushSummary> {
  mergeIntoQueue([item]);
  notifyPendingCount();
  return drainAndFlushPendingNotifications();
}

export async function clearPendingNotificationQueue(): Promise<void> {
  sessionGeneration += 1;
  pendingQueue = [];
  hasHydratedQueue = true;
  flushQueued = false;
  lastFlushAttemptAt = 0;
  notifyPendingCount();
  if (isSupported()) {
    await drainPendingNotifications().catch(() => []);
  }
  await SecureStore.deleteItemAsync(PENDING_QUEUE_STORAGE_KEY).catch(() => {});
  useCaptureToastStore.getState().clear();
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
        !String(response.config?.url ?? "").includes(INGEST_ENDPOINT) &&
        Date.now() - lastFlushAttemptAt >= INTERCEPTOR_FLUSH_COOLDOWN_MS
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
  useCaptureToastStore.getState().clear();
}
