import { AppState, PermissionsAndroid, Platform, type AppStateStatus } from "react-native";
import * as SecureStore from "expo-secure-store";
import { onlineManager } from "@tanstack/react-query";

import {
  addNotificationCapturedListener,
  drainPendingNotifications,
  isCaptureEnabled,
  isNotificationAccessGranted,
  isSupported,
  type CapturedTeamsNotification,
} from "../../../modules/teams-notification-capture";
import { apiClient } from "../apiClient";
import { queryClient } from "../queryClient";
import { useAuthStore } from "../../stores/authStore";
import { useCaptureToastStore } from "../../stores/captureToastStore";
import {
  clearPendingNotificationQueue,
  drainAndFlushPendingNotifications,
  getNotificationCaptureSnapshot,
  isPostNotificationsGranted,
  mapCapturedNotificationToIngestPayload,
  requestPostNotificationsPermission,
  resetNotificationCaptureServiceForTests,
  startNotificationCaptureBridge,
} from "../notificationCaptureService";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("../../../modules/teams-notification-capture", () => ({
  isSupported: jest.fn(),
  isNotificationAccessGranted: jest.fn(),
  isCaptureEnabled: jest.fn(),
  setCaptureEnabled: jest.fn(),
  openNotificationAccessSettings: jest.fn(),
  addNotificationCapturedListener: jest.fn(),
  drainPendingNotifications: jest.fn(),
}));

jest.mock("../apiClient", () => ({
  apiClient: {
    post: jest.fn(),
    interceptors: {
      response: {
        use: jest.fn(() => 1),
        eject: jest.fn(),
      },
    },
  },
  registerUnauthorizedHandler: jest.fn(),
}));

const mockedIsSupported = isSupported as jest.Mock;
const mockedIsGranted = isNotificationAccessGranted as jest.Mock;
const mockedIsCaptureEnabled = isCaptureEnabled as jest.Mock;
const mockedAddListener = addNotificationCapturedListener as jest.Mock;
const mockedDrain = drainPendingNotifications as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;
const mockedGetItem = SecureStore.getItemAsync as jest.Mock;
const mockedSetItem = SecureStore.setItemAsync as jest.Mock;
const mockedDeleteItem = SecureStore.deleteItemAsync as jest.Mock;

function makeCaptured(overrides: Partial<CapturedTeamsNotification> = {}): CapturedTeamsNotification {
  return {
    id: "notif-cs301-lab4",
    packageName: "com.microsoft.teams",
    title: "CS 301 - Data Structures",
    text: "New assignment: Lab 4. Due Oct 15 at 11:59 PM",
    subText: "Assignments",
    channelId: "edu_assignments",
    postedAt: 1791622800000,
    capturedAt: 1791622801000,
    ...overrides,
  };
}

describe("notificationCaptureService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetNotificationCaptureServiceForTests();
    mockedIsSupported.mockReturnValue(true);
    mockedIsGranted.mockReturnValue(true);
    mockedIsCaptureEnabled.mockReturnValue(true);
    mockedDrain.mockResolvedValue([]);
    mockedGetItem.mockResolvedValue(null);
    mockedSetItem.mockResolvedValue(undefined);
    mockedDeleteItem.mockResolvedValue(undefined);
    mockedAddListener.mockReturnValue({ remove: jest.fn() });
  });

  it("computes snapshot status across unavailable, access_needed, paused, and active", () => {
    mockedIsSupported.mockReturnValue(false);
    expect(getNotificationCaptureSnapshot().status).toBe("unavailable");

    mockedIsSupported.mockReturnValue(true);
    mockedIsGranted.mockReturnValue(false);
    mockedIsCaptureEnabled.mockReturnValue(true);
    expect(getNotificationCaptureSnapshot().status).toBe("access_needed");

    mockedIsGranted.mockReturnValue(true);
    mockedIsCaptureEnabled.mockReturnValue(false);
    expect(getNotificationCaptureSnapshot().status).toBe("paused");

    mockedIsCaptureEnabled.mockReturnValue(true);
    expect(getNotificationCaptureSnapshot().status).toBe("active");
  });

  it("maps CapturedTeamsNotification to backend /sync/notifications/ingest/ payload", () => {
    const payload = mapCapturedNotificationToIngestPayload(makeCaptured());
    expect(payload).toEqual({
      notification_key: "notif-cs301-lab4",
      posted_at: 1791622800000,
      title: "CS 301 - Data Structures",
      body: "New assignment: Lab 4. Due Oct 15 at 11:59 PM",
      sub_text: "Assignments",
      channel_id: "edu_assignments",
      package_name: "com.microsoft.teams",
    });
  });

  it("drains native notifications, posts to ingest, and invalidates assignment + diagnostics caches", async () => {
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
    const notif = makeCaptured();
    mockedDrain.mockResolvedValueOnce([notif]);
    mockedPost.mockResolvedValueOnce({ data: { status: "created" } });

    await drainAndFlushPendingNotifications();

    expect(mockedPost).toHaveBeenCalledWith(
      "/sync/notifications/ingest/",
      mapCapturedNotificationToIngestPayload(notif)
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["assignments"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["sync-history"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["workload-metrics"] });
    expect(getNotificationCaptureSnapshot().pendingCount).toBe(0);
    invalidateSpy.mockRestore();
  });

  it("persists failed network deliveries in offline queue and retries on next flush", async () => {
    const notif = makeCaptured({ id: "notif-offline-1" });
    mockedDrain.mockResolvedValueOnce([notif]);
    mockedPost.mockRejectedValueOnce(new Error("Network Error"));

    await drainAndFlushPendingNotifications();

    expect(getNotificationCaptureSnapshot().pendingCount).toBe(1);
    expect(mockedSetItem).toHaveBeenCalledWith(
      "teamly_pending_notif_capture_queue",
      expect.stringContaining("notif-offline-1")
    );

    mockedDrain.mockResolvedValueOnce([]);
    mockedPost.mockResolvedValueOnce({ data: { status: "created" } });

    await drainAndFlushPendingNotifications();

    expect(mockedPost).toHaveBeenCalledTimes(2);
    expect(getNotificationCaptureSnapshot().pendingCount).toBe(0);
    expect(mockedDeleteItem).toHaveBeenCalledWith("teamly_pending_notif_capture_queue");
  });

  it("drops 400 non-assignment poison payloads without retrying forever", async () => {
    const notif = makeCaptured({ id: "notif-bad-1" });
    mockedDrain.mockResolvedValueOnce([notif]);
    mockedPost.mockRejectedValueOnce({ response: { status: 400 } });

    await drainAndFlushPendingNotifications();

    expect(getNotificationCaptureSnapshot().pendingCount).toBe(0);
    expect(mockedDeleteItem).toHaveBeenCalledWith("teamly_pending_notif_capture_queue");
  });

  it("drains on live capture event, AppState active, and onlineManager recovery", async () => {
    let liveCallback: ((n: CapturedTeamsNotification) => void) | undefined;
    mockedAddListener.mockImplementation((cb) => {
      liveCallback = cb;
      return { remove: jest.fn() };
    });

    let appStateCallback: ((s: AppStateStatus) => void) | undefined;
    const appStateSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_event, cb) => {
        appStateCallback = cb;
        return { remove: jest.fn() } as never;
      });

    let onlineCallback: ((online: boolean) => void) | undefined;
    const onlineSpy = jest
      .spyOn(onlineManager, "subscribe")
      .mockImplementation((cb) => {
        onlineCallback = cb;
        return jest.fn();
      });

    mockedPost.mockResolvedValue({ data: { status: "deduplicated" } });

    const cleanup = startNotificationCaptureBridge();
    await new Promise((r) => setTimeout(r, 0));

    expect(mockedDrain).toHaveBeenCalledTimes(1);

    liveCallback?.(makeCaptured({ id: "notif-live-1" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(mockedPost).toHaveBeenCalledWith(
      "/sync/notifications/ingest/",
      expect.objectContaining({ notification_key: "notif-live-1" })
    );

    appStateCallback?.("active");
    await new Promise((r) => setTimeout(r, 0));
    expect(mockedDrain.mock.calls.length).toBeGreaterThanOrEqual(3);

    onlineCallback?.(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockedDrain.mock.calls.length).toBeGreaterThanOrEqual(4);

    cleanup();
    appStateSpy.mockRestore();
    onlineSpy.mockRestore();
  });

  it("wipes native and persisted pending queue on clearPendingNotificationQueue and authStore.logout()", async () => {
    const notif = makeCaptured({ id: "notif-logout-1" });
    mockedDrain.mockResolvedValueOnce([notif]).mockResolvedValueOnce([]);
    mockedPost.mockRejectedValueOnce(new Error("Offline"));

    await drainAndFlushPendingNotifications();
    expect(getNotificationCaptureSnapshot().pendingCount).toBe(1);

    await useAuthStore.getState().logout();

    expect(getNotificationCaptureSnapshot().pendingCount).toBe(0);
    expect(mockedDeleteItem).toHaveBeenCalledWith("teamly_pending_notif_capture_queue");

    await clearPendingNotificationQueue();
    expect(getNotificationCaptureSnapshot().pendingCount).toBe(0);
  });

  it("enqueues capture toasts for created and updated outcomes and stays silent for deduplicated, ignoredGraph, and 400 drops", async () => {
    mockedDrain.mockResolvedValueOnce([
      makeCaptured({ id: "notif-created", title: "CS 301" }),
      makeCaptured({ id: "notif-updated", title: "CS 301" }),
      makeCaptured({ id: "notif-dedup", title: "CS 301" }),
      makeCaptured({ id: "notif-graph", title: "CS 301" }),
      makeCaptured({ id: "notif-chat", title: "Juan Dela Cruz" }),
    ]);

    mockedPost
      .mockResolvedValueOnce({
        data: {
          status: "created",
          assignment_id: 101,
          subject_name: "CS 301",
          title: "Lab 4: Binary Trees",
          due_at: "2026-11-20T23:59:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          status: "updated",
          assignment_id: 102,
          subject_name: "CS 301",
          title: "Lab 4: Binary Trees",
          due_at: "2026-11-25T17:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: { status: "deduplicated" },
      })
      .mockResolvedValueOnce({
        data: { status: "ignored_graph_precedence" },
      })
      .mockRejectedValueOnce({
        response: { status: 400 },
      });

    await drainAndFlushPendingNotifications();

    const toasts = useCaptureToastStore.getState().queue;
    expect(toasts).toHaveLength(2);
    expect(toasts[0]).toMatchObject({
      kind: "created",
      assignmentId: 101,
      title: "Lab 4: Binary Trees",
      subjectName: "CS 301",
      dueAt: "2026-11-20T23:59:00Z",
    });
    expect(toasts[1]).toMatchObject({
      kind: "updated",
      assignmentId: 102,
      title: "Lab 4: Binary Trees",
      subjectName: "CS 301",
      dueAt: "2026-11-25T17:00:00Z",
    });

    await clearPendingNotificationQueue();
    expect(useCaptureToastStore.getState().queue).toHaveLength(0);
  });

  it("handles POST_NOTIFICATIONS runtime permission across Android 33+, Android <33, and iOS", async () => {
    const originalOs = Platform.OS;
    const originalVersionDescriptor = Object.getOwnPropertyDescriptor(
      Platform,
      "Version"
    );
    const setPlatformVersion = (version: number | string) => {
      Object.defineProperty(Platform, "Version", {
        configurable: true,
        value: version,
      });
    };
    const checkSpy = jest.spyOn(PermissionsAndroid, "check");
    const requestSpy = jest.spyOn(PermissionsAndroid, "request");

    try {
      Platform.OS = "ios";
      await expect(isPostNotificationsGranted()).resolves.toBe(true);
      await expect(requestPostNotificationsPermission()).resolves.toBe(true);
      expect(checkSpy).not.toHaveBeenCalled();

      Platform.OS = "android";
      setPlatformVersion(32);
      await expect(isPostNotificationsGranted()).resolves.toBe(true);
      await expect(requestPostNotificationsPermission()).resolves.toBe(true);
      expect(checkSpy).not.toHaveBeenCalled();

      setPlatformVersion(33);
      checkSpy.mockResolvedValueOnce(false);
      await expect(isPostNotificationsGranted()).resolves.toBe(false);

      checkSpy.mockResolvedValueOnce(true);
      await expect(isPostNotificationsGranted()).resolves.toBe(true);

      checkSpy.mockResolvedValueOnce(true);
      await expect(requestPostNotificationsPermission()).resolves.toBe(true);
      expect(requestSpy).not.toHaveBeenCalled();

      checkSpy.mockResolvedValueOnce(false);
      requestSpy.mockResolvedValueOnce(PermissionsAndroid.RESULTS.GRANTED);
      await expect(requestPostNotificationsPermission()).resolves.toBe(true);
      expect(requestSpy).toHaveBeenCalledWith("android.permission.POST_NOTIFICATIONS");

      checkSpy.mockResolvedValueOnce(false);
      requestSpy.mockResolvedValueOnce(PermissionsAndroid.RESULTS.DENIED);
      await expect(requestPostNotificationsPermission()).resolves.toBe(false);
    } finally {
      Platform.OS = originalOs;
      if (originalVersionDescriptor) {
        Object.defineProperty(Platform, "Version", originalVersionDescriptor);
      }
      checkSpy.mockRestore();
      requestSpy.mockRestore();
    }
  });
});
