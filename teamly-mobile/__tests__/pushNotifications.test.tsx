import React from "react";
import { Platform } from "react-native";
import {
  addNotificationResponseReceivedListener,
  AndroidImportance,
  getExpoPushTokenAsync,
  getLastNotificationResponseAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from "expo-notifications";
import { render, waitFor } from "@testing-library/react-native";
import { apiClient } from "@/services/apiClient";
import { tokenStorage } from "@/services/tokenStorage";
import { useAuthStore } from "@/stores/authStore";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import {
  _resetPushNotificationStateForTests,
  registerForPushNotificationsAsync,
} from "@/services/pushNotificationService";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("expo-device", () => ({
  isDevice: true,
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      extra: {
        eas: {
          projectId: "test-eas-project-id",
        },
      },
    },
  },
}));

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(() => Promise.resolve(null)),
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
    delete: jest.fn(),
  },
  registerUnauthorizedHandler: jest.fn(),
}));

jest.mock("@/services/tokenStorage", () => ({
  tokenStorage: {
    getAccessToken: jest.fn(),
    getRefreshToken: jest.fn(),
    saveTokens: jest.fn(),
    clearTokens: jest.fn(),
  },
}));

jest.mock("@/services/notificationCaptureService", () => ({
  clearPendingNotificationQueue: jest.fn(() => Promise.resolve()),
}));

function HookHarness({ isAuthenticated }: { isAuthenticated: boolean }) {
  usePushNotifications(isAuthenticated);
  return null;
}

describe("Push Notifications Integration (#82)", () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    _resetPushNotificationStateForTests();
    Platform.OS = "android";
    (apiClient.post as jest.Mock).mockResolvedValue({ status: 201, data: {} });
    (apiClient.delete as jest.Mock).mockResolvedValue({ status: 204 });
    (tokenStorage.getRefreshToken as jest.Mock).mockResolvedValue("refresh-tok");
    (tokenStorage.clearTokens as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => {
    Platform.OS = originalPlatform;
  });

  it("degrades gracefully when notification permission is denied without repeated prompts", async () => {
    (getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
    });
    (requestPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
    });

    const token1 = await registerForPushNotificationsAsync();
    const token2 = await registerForPushNotificationsAsync();

    expect(token1).toBeNull();
    expect(token2).toBeNull();
    expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it("sets Android channel, registers Expo push token on auth, and deregisters before clearing tokens on logout", async () => {
    const callOrder: string[] = [];

    (getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });
    (getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: "ExponentPushToken[device-123]",
    });
    (apiClient.delete as jest.Mock).mockImplementation(async () => {
      callOrder.push("delete-device");
      return { status: 204 };
    });
    (tokenStorage.clearTokens as jest.Mock).mockImplementation(async () => {
      callOrder.push("clear-tokens");
    });

    await render(<HookHarness isAuthenticated={true} />);

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith("/notifications/devices/", {
        token: "ExponentPushToken[device-123]",
        platform: "android",
      });
    });

    expect(setNotificationChannelAsync).toHaveBeenCalledWith(
      "teamly-alerts",
      expect.objectContaining({
        name: "Reminders & Alerts",
        importance: AndroidImportance.HIGH,
      })
    );

    await useAuthStore.getState().logout();

    expect(apiClient.delete).toHaveBeenCalledWith("/notifications/devices/", {
      data: { token: "ExponentPushToken[device-123]" },
      timeout: 1500,
    });
    expect(callOrder.indexOf("delete-device")).toBeLessThan(
      callOrder.indexOf("clear-tokens")
    );
  });

  it("routes foreground/background and cold-launch notification taps to /assignment/[id]", async () => {
    (getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });
    (getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: "ExponentPushToken[tap-1]",
    });
    (getLastNotificationResponseAsync as jest.Mock).mockResolvedValue({
      notification: {
        request: {
          identifier: "cold-notif-1",
          content: {
            data: { assignment_id: 42, kind: "DEADLINE" },
          },
        },
      },
    });

    await render(<HookHarness isAuthenticated={true} />);

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/assignment/42");
    });

    const listenerCallback = (
      addNotificationResponseReceivedListener as jest.Mock
    ).mock.calls[0]?.[0] as ((res: unknown) => void) | undefined;

    listenerCallback?.({
      notification: {
        request: {
          identifier: "warm-notif-2",
          content: {
            data: { assignment_id: "99", kind: "NEW_ASSIGNMENT" },
          },
        },
      },
    });

    expect(mockPush).toHaveBeenCalledWith("/assignment/99");
  });
});
