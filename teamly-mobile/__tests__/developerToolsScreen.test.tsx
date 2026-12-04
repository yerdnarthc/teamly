import React from "react";
import { Platform } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import Constants from "expo-constants";

import * as dialogStore from "../src/stores/dialogStore";
import DeveloperToolsScreen from "../app/developer-tools";
import { apiClient } from "../src/services/apiClient";
import {
  fetchGraphSandboxStatus,
  mutateGraphSandbox,
  runGraphSandboxSync,
} from "../src/services/graphSandboxService";
import { simulateTeamsNotificationCapture } from "../src/services/notificationCaptureDevHarness";

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      scheme: "teamly-dev",
      android: { package: "com.yerdnarthc.teamly.dev" },
    },
  },
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => {
    const { View } = require("react-native");
    return <View {...props}>{children}</View>;
  },
}));

jest.mock("lucide-react-native", () => ({
  AlertTriangle: () => null,
  ArrowLeft: () => null,
  BellRing: () => null,
  ChevronRight: () => null,
  Database: () => null,
  FlaskConical: () => null,
  RefreshCw: () => null,
  RotateCcw: () => null,
}));

jest.mock("../src/components/MotionPrimitives", () => ({
  AnimatedStatusBanner: ({
    children,
    ...props
  }: {
    children: React.ReactNode;
    transitionKey?: string;
  }) => {
    const { View } = require("react-native");
    return <View {...props}>{children}</View>;
  },
  SpinningIcon: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("../src/components/PressableScale", () => ({
  PressableScale: ({
    children,
    onPress,
    disabled,
    ...props
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
  }) => {
    const { TouchableOpacity } = require("react-native");
    return (
      <TouchableOpacity onPress={onPress} disabled={disabled} {...props}>
        {children}
      </TouchableOpacity>
    );
  },
}));

jest.mock("../src/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    interceptors: {
      response: { use: jest.fn(() => 1), eject: jest.fn() },
    },
  },
}));

jest.mock("../src/services/notificationCaptureDevHarness", () => {
  const actual = jest.requireActual(
    "../src/services/notificationCaptureDevHarness"
  );
  return {
    ...actual,
    simulateTeamsNotificationCapture: jest.fn(),
  };
});

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;
const mockedSimNotif = simulateTeamsNotificationCapture as jest.Mock;

function setDevGlobal(value: boolean): void {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = value;
}

function makeSandboxStatus(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    revision: 1,
    anchor_at: "2026-10-12T09:00:00+00:00",
    class_count: 4,
    baseline_assignment_count: 7,
    active_assignment_count: 7,
    dropped_count: 0,
    remaining_pool_count: 12,
    shifted_deadline_count: 0,
    updated_instructions_count: 0,
    notification_upgrade_enabled: false,
    last_action: null,
    ...overrides,
  };
}

  const createdClients: QueryClient[] = [];

  function createQueryClient() {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    createdClients.push(qc);
    return qc;
  }

  async function renderWithQueryClient() {
    const qc = createQueryClient();
    const invalidateSpy = jest.spyOn(qc, "invalidateQueries");
    const utils = await render(
      <QueryClientProvider client={qc}>
        <DeveloperToolsScreen />
      </QueryClientProvider>
    );
    return { ...utils, qc, invalidateSpy };
  }

describe("DeveloperToolsScreen", () => {
  const originalDev = __DEV__;
  const originalVariant = process.env.APP_VARIANT;
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = "android";
    setDevGlobal(true);
    delete process.env.APP_VARIANT;
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-dev",
      android: { package: "com.yerdnarthc.teamly.dev" },
    };
  });

  afterEach(() => {
    for (const qc of createdClients.splice(0)) {
      qc.clear();
    }
    setDevGlobal(originalDev);
    Platform.OS = originalPlatform;
    if (originalVariant === undefined) {
      delete process.env.APP_VARIANT;
    } else {
      process.env.APP_VARIANT = originalVariant;
    }
  });

  it("allows preview builds and blocks production builds completely", async () => {
    mockedGet.mockResolvedValue({ data: makeSandboxStatus() });
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly-preview",
      android: { package: "com.yerdnarthc.teamly.preview" },
    };
    const previewTree = await renderWithQueryClient();
    expect(previewTree.queryByTestId("developer-tools-screen")).toBeTruthy();

    mockedGet.mockClear();
    (Constants as unknown as { expoConfig: Record<string, unknown> }).expoConfig = {
      scheme: "teamly",
      android: { package: "com.yerdnarthc.teamly" },
    };
    process.env.APP_VARIANT = "production";
    const prodTree = await renderWithQueryClient();
    expect(prodTree.queryByTestId("developer-tools-screen")).toBeNull();
    expect(mockedGet).not.toHaveBeenCalled();
    await expect(fetchGraphSandboxStatus()).rejects.toThrow(/disabled/i);
    await expect(mutateGraphSandbox("drop_assignment")).rejects.toThrow(/disabled/i);
    await expect(runGraphSandboxSync()).rejects.toThrow(/disabled/i);
  });

  it("triggers relocated Notification Capture simulation and displays result banner", async () => {
    mockedGet.mockResolvedValue({ data: makeSandboxStatus() });
    mockedSimNotif.mockResolvedValueOnce({
      scenario: "new_assignment",
      outcome: "created",
      message: "Simulated Teams assignment created (CS 301 - Lab 4).",
    });

    const { getByTestId, findByTestId } = await renderWithQueryClient();

    await waitFor(() => {
      expect(getByTestId("notif-capture-dev-harness")).toBeTruthy();
    });

    fireEvent.press(getByTestId("dev-sim-new-assignment"));

    expect(await findByTestId("dev-sim-result-banner")).toBeTruthy();
  }, 15000);

  it("displays clear recovery notice when backend TEAMS_DEMO_FALLBACK is disabled (403)", async () => {
    mockedGet.mockRejectedValue({
      response: { status: 403, data: { error_code: "demo_fallback_disabled" } },
    });

    const { getByTestId, getByText } = await renderWithQueryClient();

    expect(getByTestId("developer-tools-screen")).toBeTruthy();

    await waitFor(
      () => {
        expect(getByTestId("sandbox-disabled-notice")).toBeTruthy();
        expect(getByText("DISABLED (403)")).toBeTruthy();
        expect(getByText(/TEAMS_DEMO_FALLBACK=True/)).toBeTruthy();
      },
      { timeout: 3000 }
    );
  });

  it("renders sandbox metrics, triggers actions, sync, and confirmed reset", async () => {
    mockedGet.mockResolvedValue({ data: makeSandboxStatus() });
    mockedPost
      .mockResolvedValueOnce({
        data: {
          action: "drop_assignment",
          summary: "Dropped new assignment 'Lab 5: Dijkstra Shortest Path Router'.",
          sandbox: makeSandboxStatus({
            revision: 2,
            active_assignment_count: 8,
            dropped_count: 1,
            remaining_pool_count: 11,
          }),
        },
      })
      .mockResolvedValueOnce({
        data: {
          created_count: 1,
          updated_count: 0,
          unchanged_count: 7,
          events_emitted: 1,
          result: "SUCCESS",
          message: "Synced 4 class(es): 1 new, 0 updated, 7 up-to-date.",
        },
      })
      .mockResolvedValueOnce({
        data: {
          action: "reset",
          summary: "Reset offline Graph sandbox to baseline state.",
          sandbox: makeSandboxStatus({ revision: 3 }),
        },
      });

    const alertSpy = jest
      .spyOn(dialogStore, "showAlertDialog")
      .mockImplementation((_title, _msg, buttons) => {
        const confirmBtn = buttons?.find((b) => b.style === "destructive");
        confirmBtn?.onPress?.();
      });

    const { getByTestId, getByText, invalidateSpy } = await renderWithQueryClient();

    await waitFor(() => {
      expect(getByTestId("sandbox-metrics-row")).toBeTruthy();
      expect(getByText("r1")).toBeTruthy();
    });

    expect(getByTestId("graph-sandbox-section")).toBeTruthy();
    expect(getByTestId("notif-capture-dev-harness")).toBeTruthy();

    fireEvent.press(getByTestId("sandbox-action-drop"));

    await waitFor(() => {
      expect(getByTestId("sandbox-action-banner")).toBeTruthy();
      expect(getByText(/Dijkstra/i)).toBeTruthy();
      expect(getByText("r2")).toBeTruthy();
    });

    fireEvent.press(getByTestId("sandbox-run-sync"));

    await waitFor(() => {
      expect(getByTestId("sandbox-sync-report-banner")).toBeTruthy();
      expect(getByText(/\+1 new/i)).toBeTruthy();
    });
    expect(mockedPost).toHaveBeenCalledWith("/sync/teams/", undefined, {
      timeout: 60000,
    });

    for (const key of [
      "assignments",
      "workload-metrics",
      "subjects",
      "academic-terms",
      "sync-history",
    ]) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [key] });
    }

    fireEvent.press(getByTestId("sandbox-open-diagnostics"));
    expect(mockPush).toHaveBeenCalledWith("/sync/history");

    fireEvent.press(getByTestId("sandbox-action-reset"));
    expect(alertSpy).toHaveBeenCalled();
    await waitFor(() => {
      expect(getByText(/Reset offline Graph sandbox/i)).toBeTruthy();
    });

    alertSpy.mockRestore();
  });
});
