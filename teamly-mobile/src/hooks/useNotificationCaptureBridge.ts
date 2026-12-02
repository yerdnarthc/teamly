import { useEffect } from "react";
import { startNotificationCaptureBridge } from "@/services/notificationCaptureService";

export function useNotificationCaptureBridge(isAuthenticated: boolean): void {
  useEffect(() => {
    if (!isAuthenticated) return;
    return startNotificationCaptureBridge();
  }, [isAuthenticated]);
}
