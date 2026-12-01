import type { EventSubscription, NativeModule } from "expo-modules-core";

export interface CapturedTeamsNotification {
  id: string;
  packageName: string;
  title: string;
  text: string;
  subText: string | null;
  channelId: string | null;
  postedAt: number;
  capturedAt: number;
}

export type NotificationCapturedListener = (
  notification: CapturedTeamsNotification
) => void;

export type NotificationSubscription = EventSubscription;

export type TeamsNotificationCaptureEvents = {
  onNotificationCaptured: (notification: CapturedTeamsNotification) => void;
};

export declare class TeamsNotificationCaptureNativeModule extends NativeModule<TeamsNotificationCaptureEvents> {
  isSupported(): boolean;
  isNotificationAccessGranted(): boolean;
  openNotificationAccessSettings(): Promise<boolean>;
  isCaptureEnabled(): boolean;
  setCaptureEnabled(enabled: boolean): void;
  drainPendingNotifications(): Promise<CapturedTeamsNotification[]>;
}
