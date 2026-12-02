import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

import type {
  CapturedTeamsNotification,
  NotificationCapturedListener,
  NotificationSubscription,
  TeamsNotificationCaptureNativeModule,
} from "./TeamsNotificationCapture.types";

const MODULE_NAME = "TeamsNotificationCapture";

let cachedModule: TeamsNotificationCaptureNativeModule | null = null;

export function _resetNativeModuleCacheForTests(): void {
  cachedModule = null;
}

function getNativeModule(): TeamsNotificationCaptureNativeModule | null {
  if (Platform.OS !== "android") {
    return null;
  }
  if (!cachedModule) {
    cachedModule =
      requireOptionalNativeModule<TeamsNotificationCaptureNativeModule>(
        MODULE_NAME
      );
  }
  return cachedModule;
}

export function isSupported(): boolean {
  return Boolean(getNativeModule()?.isSupported());
}

export function isNotificationAccessGranted(): boolean {
  return Boolean(getNativeModule()?.isNotificationAccessGranted());
}

export async function openNotificationAccessSettings(): Promise<boolean> {
  const native = getNativeModule();
  if (!native) {
    return false;
  }
  return native.openNotificationAccessSettings();
}

export function isCaptureEnabled(): boolean {
  return Boolean(getNativeModule()?.isCaptureEnabled());
}

export function setCaptureEnabled(enabled: boolean): void {
  getNativeModule()?.setCaptureEnabled(enabled);
}

export function addNotificationCapturedListener(
  listener: NotificationCapturedListener
): NotificationSubscription {
  const native = getNativeModule();
  if (!native) {
    return { remove: () => {} };
  }
  return native.addListener("onNotificationCaptured", listener);
}

export async function drainPendingNotifications(): Promise<
  CapturedTeamsNotification[]
> {
  const native = getNativeModule();
  if (!native) {
    return [];
  }
  return native.drainPendingNotifications();
}
