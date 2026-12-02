import React from "react";
import { Platform } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import Constants from "expo-constants";

import { NotificationCaptureCard } from "../src/components/NotificationCaptureCard";
import { apiClient } from "../src/services/apiClient";
import {
  isDevNotificationSimulationAllowed,
  simulateTeamsNotificationCapture,
} from "../src/services/notificationCaptureDevHarness";
import { resetNotificationCaptureServiceForTests } from "../src/services/notificationCaptureService";
import {
  drainPendingNotifications,
  isCaptureEnabled,
  isNotificationAccessGranted,
  isSupported,
} from "../modules/teams-notification-capture";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      scheme: "teamly-dev",
      android: {
        package: "com.yerdnarthc.teamly.dev",
      },
    },
  },
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

jest.mock("../modules/teams-notification-capture", () => ({
  isSupported: jest.fn(() => true),
  isNotificationAccessGranted: jest.fn(() => true),
  isCaptureEnabled: jest.fn(() => true),
  setCaptureEnabled: jest.fn(),
  openNotificationAccessSettings: jest.fn(async () => true),
  addNotificationCapturedListener: jest.fn(() => ({ remove: jest.fn() })),
  drainPendingNotifications: jest.fn(async () => []),
}));

jest.mock("../src/services/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
    interceptors: {
      response: {
        use: jest.fn(() => 1),
        eject: jest.fn(),
      },
    },
  },
}));

jest.mock("lucide-react-native", () => ({
  BatteryCharging: () => null,
  BellRing: () => null,
  ExternalLink: () => null,
  FlaskConical: () => null,
  Info: () => null,
  ShieldCheck: () => null,
}));

const mockedPost = apiClient.post as jest.Mock;
const mockedDrain = drainPendingNotifications as jest.Mock;
const mockedIsSupported = isSupported as jest.Mock;
const mockedIsGranted = isNotificationAccessGranted as jest.Mock;
const mockedIsEnabled = isCaptureEnabled as jest.Mock;

function setDevGlobal(value: boolean): void {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
}

describe("notificationCaptureDevHarness", () => {
  const originalDev = __DEV__;
  const originalVariant = process.env.APP_VARIANT;
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    resetNotificationCaptureServiceForTests();
    Platform.OS = "android";
    setDevGlobal(true);
    delete process.env.APP_VARIANT;
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-dev",
      android: { package: "com.yerdnarthc.teamly.dev" },
    };
    mockedIsSupported.mockReturnValue(true);
    mockedIsGranted.mockReturnValue(true);
    mockedIsEnabled.mockReturnValue(true);
    mockedDrain.mockResolvedValue([]);
  });

  afterEach(() => {
    setDevGlobal(originalDev);
    Platform.OS = originalPlatform;
    if (originalVariant === undefined) {
      delete process.env.APP_VARIANT;
    } else {
      process.env.APP_VARIANT = originalVariant;
    }
  });

  it("allows simulation only in __DEV__ development builds and blocks preview/production", async () => {
    expect(isDevNotificationSimulationAllowed()).toBe(true);

    setDevGlobal(false);
    expect(isDevNotificationSimulationAllowed()).toBe(false);
    await expect(
      simulateTeamsNotificationCapture("new_assignment")
    ).rejects.toThrow(/disabled outside development/i);
    expect(mockedPost).not.toHaveBeenCalled();

    setDevGlobal(true);
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-preview",
      android: { package: "com.yerdnarthc.teamly.preview" },
    };
    expect(isDevNotificationSimulationAllowed()).toBe(false);
    await expect(
      simulateTeamsNotificationCapture("new_assignment")
    ).rejects.toThrow(/disabled outside development/i);

    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly",
      android: { package: "com.yerdnarthc.teamly" },
    };
    expect(isDevNotificationSimulationAllowed()).toBe(false);
    await expect(
      simulateTeamsNotificationCapture("new_assignment")
    ).rejects.toThrow(/disabled outside development/i);

    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-dev",
      android: { package: "com.yerdnarthc.teamly.dev" },
    };
    process.env.APP_VARIANT = "production";
    expect(isDevNotificationSimulationAllowed()).toBe(false);
  });

  it("simulates new assignment, idempotent replay, deadline shift, and ignored chat through ingest", async () => {
    mockedPost
      .mockResolvedValueOnce({ data: { status: "created" } })
      .mockResolvedValueOnce({ data: { status: "deduplicated" } })
      .mockResolvedValueOnce({ data: { status: "updated" } })
      .mockRejectedValueOnce({ response: { status: 400 } });

    const created = await simulateTeamsNotificationCapture("new_assignment");
    expect(created.outcome).toBe("created");
    expect(mockedPost).toHaveBeenNthCalledWith(
      1,
      "/sync/notifications/ingest/",
      expect.objectContaining({
        title: "CS 301 - Data Structures",
        body: expect.stringContaining("Lab 4: Binary Trees"),
        channel_id: "edu_assignments",
        package_name: "com.microsoft.teams",
      })
    );

    const replay = await simulateTeamsNotificationCapture("new_assignment");
    expect(replay.outcome).toBe("deduplicated");

    const shifted = await simulateTeamsNotificationCapture("deadline_shift");
    expect(shifted.outcome).toBe("updated");
    expect(mockedPost).toHaveBeenNthCalledWith(
      3,
      "/sync/notifications/ingest/",
      expect.objectContaining({
        body: expect.stringContaining("due date changed to Nov 25"),
      })
    );

    const ignored = await simulateTeamsNotificationCapture("non_assignment_chat");
    expect(ignored.outcome).toBe("ignored");
  });

  it("never renders dev simulation controls in non-dev or preview/production builds", async () => {
    setDevGlobal(false);
    const nonDevView = await render(<NotificationCaptureCard isDark={false} />);
    expect(nonDevView.queryByTestId("notif-capture-dev-harness")).toBeNull();

    setDevGlobal(true);
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-preview",
      android: { package: "com.yerdnarthc.teamly.preview" },
    };
    const previewView = await render(<NotificationCaptureCard isDark={false} />);
    expect(previewView.queryByTestId("notif-capture-dev-harness")).toBeNull();

    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly",
      android: { package: "com.yerdnarthc.teamly" },
    };
    process.env.APP_VARIANT = "production";
    const prodView = await render(<NotificationCaptureCard isDark={false} />);
    expect(prodView.queryByTestId("notif-capture-dev-harness")).toBeNull();
  });

  it("renders dev simulation controls in Teamly (Dev) and surfaces simulation banner", async () => {
    mockedPost.mockResolvedValueOnce({ data: { status: "created" } });

    const { getByTestId, getByText } = await render(
      <NotificationCaptureCard isDark={false} />
    );

    expect(getByTestId("notif-capture-dev-harness")).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId("dev-sim-new-assignment"));
    });

    await waitFor(() => {
      expect(getByTestId("dev-sim-result-banner")).toBeTruthy();
      expect(getByText(/created/i)).toBeTruthy();
    });
  });
});
