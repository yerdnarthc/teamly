import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import {
  addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync,
  type NotificationResponse,
} from "expo-notifications";
import {
  configureNotificationHandler,
  extractAssignmentRouteFromResponse,
  registerForPushNotificationsAsync,
} from "@/services/pushNotificationService";

export function usePushNotifications(isAuthenticated: boolean) {
  const router = useRouter();
  const handledResponseIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isAuthenticated) return;
    configureNotificationHandler();
    void registerForPushNotificationsAsync();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const handleResponse = (
      response: NotificationResponse | null | undefined
    ) => {
      if (!response) return;
      const identifier = response.notification?.request?.identifier;
      if (identifier && handledResponseIds.current.has(identifier)) {
        return;
      }
      const route = extractAssignmentRouteFromResponse(response);
      if (!route) return;
      if (identifier) {
        handledResponseIds.current.add(identifier);
      }
      router.push(route as never);
    };

    void getLastNotificationResponseAsync()
      .then(handleResponse)
      .catch(() => {});

    const subscription =
      addNotificationResponseReceivedListener(handleResponse);

    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, router]);
}
