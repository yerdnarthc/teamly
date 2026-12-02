import React from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { NotificationCaptureCard } from "../src/components/NotificationCaptureCard";
import {
  drainAndFlushPendingNotifications,
  getNotificationCaptureSnapshot,
  isPostNotificationsGranted,
  openNotificationAccessSettings,
  requestPostNotificationsPermission,
  setCaptureEnabled,
  subscribePendingCount,
  type NotificationCaptureSnapshot,
} from "../src/services/notificationCaptureService";

jest.mock("lucide-react-native", () => ({
  BatteryCharging: () => null,
  BellRing: () => null,
  ExternalLink: () => null,
  FlaskConical: () => null,
  Info: () => null,
  ShieldCheck: () => null,
}));

jest.mock("../src/services/notificationCaptureService", () => ({
  getNotificationCaptureSnapshot: jest.fn(),
  isPostNotificationsGranted: jest.fn(async () => true),
  openNotificationAccessSettings: jest.fn(),
  requestPostNotificationsPermission: jest.fn(async () => true),
  setCaptureEnabled: jest.fn(),
  drainAndFlushPendingNotifications: jest.fn(async () => {}),
  subscribePendingCount: jest.fn(() => () => {}),
}));

const mockedGetSnapshot = getNotificationCaptureSnapshot as jest.Mock;
const mockedIsPostNotifGranted = isPostNotificationsGranted as jest.Mock;
const mockedOpenSettings = openNotificationAccessSettings as jest.Mock;
const mockedRequestPostNotif = requestPostNotificationsPermission as jest.Mock;
const mockedSetCaptureEnabled = setCaptureEnabled as jest.Mock;
const mockedDrainAndFlush = drainAndFlushPendingNotifications as jest.Mock;
const mockedSubscribePending = subscribePendingCount as jest.Mock;

function makeSnapshot(
  overrides: Partial<NotificationCaptureSnapshot> = {}
): NotificationCaptureSnapshot {
  return {
    supported: true,
    permissionGranted: false,
    captureEnabled: false,
    status: "access_needed",
    pendingCount: 0,
    ...overrides,
  };
}

describe("NotificationCaptureCard", () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetSnapshot.mockReset();
    Platform.OS = "android";
    mockedIsPostNotifGranted.mockResolvedValue(true);
    mockedRequestPostNotif.mockResolvedValue(true);
    mockedOpenSettings.mockResolvedValue(true);
    mockedDrainAndFlush.mockResolvedValue(undefined);
    mockedSubscribePending.mockReturnValue(() => {});
  });

  afterEach(() => {
    Platform.OS = originalPlatform;
  });

  it("renders privacy disclosure, ACCESS NEEDED badge, 1-tap Settings CTA, OEM tip, and forward-only notice", async () => {
    mockedGetSnapshot.mockReturnValue(makeSnapshot());

    const { getByTestId, getByText } = await render(
      <NotificationCaptureCard isDark={false} />
    );

    expect(getByTestId("notif-capture-status-pill")).toBeTruthy();
    expect(getByText("ACCESS NEEDED")).toBeTruthy();
    expect(getByTestId("notif-capture-privacy-disclosure")).toBeTruthy();
    expect(getByText(/com\.microsoft\.teams/i)).toBeTruthy();
    expect(getByText(/private.*discarded on-device/i)).toBeTruthy();
    expect(getByTestId("notif-capture-scope-notes")).toBeTruthy();
    expect(getByText(/Unrestricted/i)).toBeTruthy();
    expect(getByText(/forward-only/i)).toBeTruthy();

    fireEvent.press(getByTestId("notif-capture-settings-button"));
    expect(mockedOpenSettings).toHaveBeenCalledTimes(1);

    const toggle = getByTestId("notif-capture-toggle");
    expect(toggle.props.accessibilityState?.disabled).toBe(true);
  });

  it("enables capture toggle when permission is granted, flushes on turn-on, and refreshes on AppState active", async () => {
    let appStateHandler: ((state: AppStateStatus) => void) | undefined;
    const appStateSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_event, cb) => {
        appStateHandler = cb;
        return { remove: jest.fn() } as never;
      });

    mockedGetSnapshot
      .mockReturnValueOnce(
        makeSnapshot({
          permissionGranted: true,
          captureEnabled: false,
          status: "paused",
        })
      )
      .mockReturnValueOnce(
        makeSnapshot({
          permissionGranted: true,
          captureEnabled: true,
          status: "active",
          pendingCount: 2,
        })
      )
      .mockReturnValue(
        makeSnapshot({
          permissionGranted: true,
          captureEnabled: true,
          status: "active",
          pendingCount: 0,
        })
      );

    const { getByTestId, getByText } = await render(
      <NotificationCaptureCard isDark={true} />
    );

    expect(getByText("PAUSED")).toBeTruthy();

    const toggle = getByTestId("notif-capture-toggle");
    expect(toggle.props.accessibilityState?.disabled).toBe(false);
    await act(async () => {
      fireEvent(toggle, "valueChange", true);
    });

    expect(mockedSetCaptureEnabled).toHaveBeenCalledWith(true);
    expect(mockedRequestPostNotif).toHaveBeenCalledTimes(1);
    expect(mockedDrainAndFlush).toHaveBeenCalledTimes(1);
    expect(getByText("ACTIVE")).toBeTruthy();

    await act(async () => {
      appStateHandler?.("active");
    });

    await waitFor(() => {
      expect(mockedGetSnapshot.mock.calls.length).toBeGreaterThanOrEqual(3);
    });

    appStateSpy.mockRestore();
  });

  it("degrades cleanly on iOS and Expo Go (unsupported runtime) without crashing", async () => {
    Platform.OS = "ios";
    mockedGetSnapshot.mockReturnValue(
      makeSnapshot({
        supported: false,
        permissionGranted: false,
        captureEnabled: false,
        status: "unavailable",
      })
    );

    const { getByTestId, getByText, queryByTestId } = await render(
      <NotificationCaptureCard isDark={false} />
    );

    expect(getByText("UNAVAILABLE")).toBeTruthy();
    expect(getByTestId("notif-capture-unsupported-note")).toBeTruthy();
    expect(queryByTestId("notif-capture-toggle")).toBeNull();

    Platform.OS = "android";
    const androidUnsupported = await render(<NotificationCaptureCard isDark={false} />);
    expect(androidUnsupported.getByTestId("notif-capture-unsupported-note")).toBeTruthy();
    expect(androidUnsupported.getByText(/Expo Go/i)).toBeTruthy();
  });

  it("auto-prompts POST_NOTIFICATIONS when capture is already active and shows blocked banner if denied", async () => {
    mockedGetSnapshot.mockReturnValue(
      makeSnapshot({
        permissionGranted: true,
        captureEnabled: true,
        status: "active",
      })
    );
    mockedIsPostNotifGranted.mockResolvedValueOnce(false);
    mockedRequestPostNotif.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const { getByTestId, queryByTestId } = await render(
      <NotificationCaptureCard isDark={false} />
    );

    await waitFor(() => {
      expect(mockedRequestPostNotif).toHaveBeenCalledTimes(1);
      expect(getByTestId("notif-capture-os-alerts-blocked")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId("notif-capture-allow-os-alerts"));
    });

    await waitFor(() => {
      expect(mockedRequestPostNotif).toHaveBeenCalledTimes(2);
      expect(queryByTestId("notif-capture-os-alerts-blocked")).toBeNull();
    });
  });
});
