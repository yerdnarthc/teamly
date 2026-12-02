import Constants from "expo-constants";

import type { CapturedTeamsNotification } from "../../modules/teams-notification-capture";
import { enqueueAndFlushNotification } from "@/services/notificationCaptureService";

const DEV_SCHEME = "teamly-dev";
const DEV_ANDROID_PACKAGE = "com.yerdnarthc.teamly.dev";

export type DevSimulationScenario =
  | "new_assignment"
  | "deadline_shift"
  | "non_assignment_chat";

export type DevSimulationOutcome =
  | "created"
  | "updated"
  | "deduplicated"
  | "ignored"
  | "queued_offline";

export interface DevSimulationResult {
  scenario: DevSimulationScenario;
  outcome: DevSimulationOutcome;
  message: string;
}

export function isDevNotificationSimulationAllowed(): boolean {
  if (typeof __DEV__ === "undefined" || __DEV__ !== true) {
    return false;
  }

  const envVariant = process.env.APP_VARIANT?.trim();
  if (envVariant && envVariant !== "development") {
    return false;
  }

  const scheme = Constants.expoConfig?.scheme;
  if (typeof scheme === "string" && scheme.length > 0 && scheme !== DEV_SCHEME) {
    return false;
  }

  const androidPkg = Constants.expoConfig?.android?.package;
  if (
    typeof androidPkg === "string" &&
    androidPkg.length > 0 &&
    androidPkg !== DEV_ANDROID_PACKAGE
  ) {
    return false;
  }

  return true;
}

export function buildDevSimulatedNotification(
  scenario: DevSimulationScenario,
  nowMs: number = Date.now()
): CapturedTeamsNotification {
  if (scenario === "deadline_shift") {
    return {
      id: "dev-sim:cs301:lab4:due-shift",
      packageName: "com.microsoft.teams",
      title: "CS 301 - Data Structures",
      text: "Lab 4: Binary Trees due date changed to Nov 25 at 5:00 PM",
      subText: "Assignments",
      channelId: "edu_assignments",
      postedAt: nowMs,
      capturedAt: nowMs,
    };
  }

  if (scenario === "non_assignment_chat") {
    return {
      id: "dev-sim:chat:ignored",
      packageName: "com.microsoft.teams",
      title: "Juan Dela Cruz",
      text: "Hey did you finish the assignment?",
      subText: null,
      channelId: "chat_1on1",
      postedAt: nowMs,
      capturedAt: nowMs,
    };
  }

  return {
    id: "dev-sim:cs301:lab4:v1",
    packageName: "com.microsoft.teams",
    title: "CS 301 - Data Structures",
    text: "New assignment: Lab 4: Binary Trees. Due Nov 20 at 11:59 PM",
    subText: "Assignments",
    channelId: "edu_assignments",
    postedAt: nowMs,
    capturedAt: nowMs,
  };
}

export async function simulateTeamsNotificationCapture(
  scenario: DevSimulationScenario
): Promise<DevSimulationResult> {
  if (!isDevNotificationSimulationAllowed()) {
    throw new Error(
      "Notification capture simulation is disabled outside development builds."
    );
  }

  const summary = await enqueueAndFlushNotification(
    buildDevSimulatedNotification(scenario)
  );

  if (summary.created > 0) {
    return {
      scenario,
      outcome: "created",
      message:
        "Simulated Teams assignment created (CS 301 · Lab 4) and logged as NOTIFICATION_CAPTURED.",
    };
  }

  if (summary.updated > 0) {
    return {
      scenario,
      outcome: "updated",
      message:
        "Simulated deadline shift updated due date (Nov 25) and recorded DeadlineHistory(source='NOTIF').",
    };
  }

  if (summary.deduplicated > 0 || summary.ignoredGraph > 0) {
    return {
      scenario,
      outcome: "deduplicated",
      message:
        summary.ignoredGraph > 0
          ? "Skipped overwrite: Graph-verified External Source Data took strict precedence."
          : "Idempotent replay verified: existing assignment deduplicated with 0 duplicates.",
    };
  }

  if (summary.dropped > 0) {
    return {
      scenario,
      outcome: "ignored",
      message:
        "Non-assignment / private chat notification rejected (400) and dropped without creating records.",
    };
  }

  return {
    scenario,
    outcome: "queued_offline",
    message: `Backend unreachable — ${summary.queued} notification(s) kept in offline retry queue.`,
  };
}
