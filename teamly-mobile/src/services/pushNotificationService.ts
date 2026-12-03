import { Platform } from "react-native";
import Constants from "expo-constants";
import { isDevice } from "expo-device";
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  type NotificationResponse,
} from "expo-notifications";
import { apiClient } from "@/services/apiClient";

export const TEAMLY_ALERTS_CHANNEL_ID = "teamly-alerts";
const LOGOUT_DEREGISTER_TIMEOUT_MS = 1500;

let notificationHandlerConfigured = false;
let registeredPushToken: string | null = null;
let permissionPromptAttempted = false;

export function _resetPushNotificationStateForTests() {
  notificationHandlerConfigured = false;
  registeredPushToken = null;
  permissionPromptAttempted = false;
}

export function configureNotificationHandler(): void {
  if (notificationHandlerConfigured) return;
  notificationHandlerConfigured = true;
  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await setNotificationChannelAsync(TEAMLY_ALERTS_CHANNEL_ID, {
    name: "Reminders & Alerts",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#2563eb",
  });
}

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    configureNotificationHandler();
    await ensureAndroidNotificationChannel();

    if (!isDevice) {
      return null;
    }

    const { status: existingStatus } = await getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      if (permissionPromptAttempted || existingStatus === "denied") {
        return null;
      }
      permissionPromptAttempted = true;
      const { status } = await requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const tokenResult = await getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenResult?.data;
    if (!token) {
      return null;
    }

    await apiClient.post("/notifications/devices/", {
      token,
      platform: Platform.OS,
    });
    registeredPushToken = token;
    return token;
  } catch {
    return null;
  }
}

export async function deregisterPushTokenAsync(): Promise<void> {
  const token = registeredPushToken;
  if (!token) return;
  registeredPushToken = null;

  const deletePromise = apiClient
    .delete("/notifications/devices/", {
      data: { token },
      timeout: LOGOUT_DEREGISTER_TIMEOUT_MS,
    })
    .catch(() => {});

  await Promise.race([
    deletePromise,
    new Promise<void>((resolve) =>
      setTimeout(resolve, LOGOUT_DEREGISTER_TIMEOUT_MS)
    ),
  ]);
}

export function extractAssignmentRouteFromResponse(
  response: NotificationResponse | null | undefined
): string | null {
  const rawId = response?.notification?.request?.content?.data?.assignment_id;
  if (typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0) {
    return `/assignment/${rawId}`;
  }
  if (typeof rawId === "string" && /^\d+$/.test(rawId.trim())) {
    return `/assignment/${rawId.trim()}`;
  }
  return null;
}
