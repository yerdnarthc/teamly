import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

import {
  _resetNativeModuleCacheForTests,
  addNotificationCapturedListener,
  drainPendingNotifications,
  isCaptureEnabled,
  isNotificationAccessGranted,
  isSupported,
  openNotificationAccessSettings,
  setCaptureEnabled,
  type CapturedTeamsNotification,
} from "../modules/teams-notification-capture";

jest.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: jest.fn(),
}));

const mockRequireOptionalNativeModule =
  requireOptionalNativeModule as jest.Mock;

describe("teams-notification-capture JS/TS wrapper", () => {
  const originalPlatform = Platform.OS;

  afterEach(() => {
    Platform.OS = originalPlatform;
    _resetNativeModuleCacheForTests();
    jest.clearAllMocks();
  });

  it("delegates to the Android native module when available", async () => {
    Platform.OS = "android";
    const sampleNotification: CapturedTeamsNotification = {
      id: "notif-1:1700000000000",
      packageName: "com.microsoft.teams",
      title: "Assignments",
      text: "CS 301: Lab 4 due tomorrow",
      subText: "CS 301",
      channelId: "edu_assignments",
      postedAt: 1700000000000,
      capturedAt: 1700000000500,
    };
    const remove = jest.fn();
    const mockNative = {
      isSupported: jest.fn(() => true),
      isNotificationAccessGranted: jest.fn(() => true),
      openNotificationAccessSettings: jest.fn(async () => true),
      isCaptureEnabled: jest.fn(() => true),
      setCaptureEnabled: jest.fn(),
      addListener: jest.fn(() => ({ remove })),
      drainPendingNotifications: jest.fn(async () => [sampleNotification]),
    };
    mockRequireOptionalNativeModule.mockReturnValue(mockNative);

    expect(isSupported()).toBe(true);
    expect(isNotificationAccessGranted()).toBe(true);
    await expect(openNotificationAccessSettings()).resolves.toBe(true);
    expect(isCaptureEnabled()).toBe(true);

    setCaptureEnabled(false);
    expect(mockNative.setCaptureEnabled).toHaveBeenCalledWith(false);

    const listener = jest.fn();
    const sub = addNotificationCapturedListener(listener);
    expect(mockNative.addListener).toHaveBeenCalledWith(
      "onNotificationCaptured",
      listener
    );
    sub.remove();
    expect(remove).toHaveBeenCalledTimes(1);

    await expect(drainPendingNotifications()).resolves.toEqual([
      sampleNotification,
    ]);
  });

  it.each(["ios", "web"] as const)(
    "degrades to safe no-op fallbacks on %s",
    async (os) => {
      Platform.OS = os;

      expect(isSupported()).toBe(false);
      expect(isNotificationAccessGranted()).toBe(false);
      await expect(openNotificationAccessSettings()).resolves.toBe(false);
      expect(isCaptureEnabled()).toBe(false);
      expect(() => setCaptureEnabled(true)).not.toThrow();

      const sub = addNotificationCapturedListener(jest.fn());
      expect(() => sub.remove()).not.toThrow();

      await expect(drainPendingNotifications()).resolves.toEqual([]);
      expect(mockRequireOptionalNativeModule).not.toHaveBeenCalled();
    }
  );

  it("degrades to safe no-op fallbacks in Expo Go on Android", async () => {
    Platform.OS = "android";
    mockRequireOptionalNativeModule.mockReturnValue(null);

    expect(isSupported()).toBe(false);
    expect(isNotificationAccessGranted()).toBe(false);
    await expect(openNotificationAccessSettings()).resolves.toBe(false);
    expect(isCaptureEnabled()).toBe(false);
    expect(() => setCaptureEnabled(true)).not.toThrow();

    const sub = addNotificationCapturedListener(jest.fn());
    expect(() => sub.remove()).not.toThrow();

    await expect(drainPendingNotifications()).resolves.toEqual([]);
  });
});

describe("withTeamsNotificationCapture config plugin", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const withTeamsNotificationCapture = require("../modules/teams-notification-capture/app.plugin.js");

  it("injects the NotificationListenerService entry idempotently and preserves existing services", () => {
    const modResults: {
      manifest: {
        "uses-permission"?: { $: { "android:name": string } }[];
        application: {
          $: { "android:name": string };
          service: { $: { "android:name": string } }[];
        }[];
      };
    } = {
      manifest: {
        "uses-permission": [
          { $: { "android:name": "android.permission.INTERNET" } },
        ],
        application: [
          {
            $: { "android:name": ".MainApplication" },
            service: [
              {
                $: { "android:name": "com.example.ExistingService" },
              },
            ],
          },
        ],
      },
    };

    const runPlugin = (config: Record<string, unknown>) => {
      const configured = withTeamsNotificationCapture(config);
      const manifestMod = configured.mods?.android?.manifest;
      expect(typeof manifestMod).toBe("function");
      return manifestMod({ ...configured, modResults });
    };

    runPlugin({});
    runPlugin({});

    const permissions = modResults.manifest["uses-permission"];
    expect(permissions).toEqual([
      { $: { "android:name": "android.permission.INTERNET" } },
      { $: { "android:name": "android.permission.POST_NOTIFICATIONS" } },
    ]);

    const services = modResults.manifest.application[0].service;
    expect(services).toHaveLength(2);
    expect(services[0].$["android:name"]).toBe("com.example.ExistingService");
    expect(services[1]).toEqual({
      $: {
        "android:name":
          "expo.modules.teamsnotificationcapture.TeamsNotificationListenerService",
        "android:exported": "true",
        "android:permission":
          "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
      },
      "intent-filter": [
        {
          action: [
            {
              $: {
                "android:name":
                  "android.service.notification.NotificationListenerService",
              },
            },
          ],
        },
      ],
    });
  });
});
