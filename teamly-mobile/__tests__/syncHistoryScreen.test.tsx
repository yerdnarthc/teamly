import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import SyncHistoryScreen, { getEventBadgeStyle } from "../app/sync/history";
import { apiClient } from "@/services/apiClient";
import { connectMicrosoftAccount } from "@/services/microsoftAuthService";
import { getNotificationCaptureSnapshot } from "@/services/notificationCaptureService";

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("@shopify/flash-list", () => {
  const React = require("react");
  const { View: RNView } = require("react-native");
  return {
    FlashList: ({
      data,
      renderItem,
      ListHeaderComponent,
    }: {
      data: any[];
      renderItem: ({ item, index }: { item: any; index: number }) => React.ReactNode;
      ListHeaderComponent?: React.ReactNode;
    }) => (
      <RNView>
        {ListHeaderComponent}
        {data.map((item, index) => (
          <RNView key={item.key ?? index}>{renderItem({ item, index })}</RNView>
        ))}
      </RNView>
    ),
  };
});

jest.mock("lucide-react-native", () => ({
  Activity: () => null,
  AlertCircle: () => null,
  AlertTriangle: () => null,
  ArrowLeft: () => null,
  BellRing: () => null,
  CheckCircle2: () => null,
  ChevronRight: () => null,
  Clock: () => null,
  Database: () => null,
  Link2: () => null,
  RefreshCw: () => null,
  X: () => null,
}));

jest.mock("@/services/notificationCaptureService", () => ({
  getNotificationCaptureSnapshot: jest.fn(() => ({
    supported: false,
    permissionGranted: false,
    captureEnabled: false,
    status: "unavailable",
    pendingCount: 0,
  })),
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

jest.mock("@/services/microsoftAuthService", () => {
  const actual = jest.requireActual("@/services/microsoftAuthService");
  return {
    ...actual,
    connectMicrosoftAccount: jest.fn(),
  };
});

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;
const mockedConnect = connectMicrosoftAccount as jest.Mock;
const mockedGetCaptureSnapshot = getNotificationCaptureSnapshot as jest.Mock;

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <View>
        <SyncHistoryScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("SyncHistoryScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("maps backend event kinds and companion NOTIFICATION_CAPTURED to distinct badges", () => {
    expect(getEventBadgeStyle("ASSIGNMENT_CREATED").label).toBe("New Task");
    expect(getEventBadgeStyle("ASSIGNMENT_UPDATED").label).toBe("Updated");
    expect(getEventBadgeStyle("DEADLINE_CHANGED").label).toBe("Due Changed");
    expect(getEventBadgeStyle("NOTIFICATION_CAPTURED").label).toBe("Captured");
  });

  it("renders distinct event badges, partial-error banner, and cursor last_error", async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        summary: { total_runs: 2, total_events: 4, last_sync_at: "2026-12-01T12:00:00Z" },
        microsoft_account: {
          is_connected: true,
          teams_user_id: "ms-1",
          tenant_id: "cit-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: false,
        },
        cursors: [
          {
            subject_id: 1,
            subject_name: "CSIT321 - Apps Dev",
            subject_color: "#2563eb",
            last_ok_at: "2026-12-01T12:00:00Z",
            last_error: "",
            has_delta_token: true,
          },
          {
            subject_id: 2,
            subject_name: "CSIT340 - Networks",
            subject_color: "#10b981",
            last_ok_at: "2026-12-01T11:00:00Z",
            last_error: "Graph API 503 Service Unavailable",
            has_delta_token: true,
          },
        ],
        runs: [
          {
            id: 42,
            started_at: "2026-12-01T12:00:00Z",
            finished_at: "2026-12-01T12:00:02Z",
            new_count: 1,
            updated_count: 2,
            result: "PARTIAL",
          },
        ],
        events: [
          {
            id: 101,
            kind: "ASSIGNMENT_CREATED",
            created_at: "2026-12-01T12:00:00Z",
            assignment: { id: 1, title: "Lab 1", subject_name: "CSIT321", subject_color: "#2563eb" },
          },
          {
            id: 102,
            kind: "ASSIGNMENT_UPDATED",
            created_at: "2026-12-01T12:00:01Z",
            assignment: { id: 2, title: "Lab 2", subject_name: "CSIT321", subject_color: "#2563eb" },
          },
          {
            id: 103,
            kind: "DEADLINE_CHANGED",
            created_at: "2026-12-01T12:00:02Z",
            assignment: { id: 3, title: "Midterm", subject_name: "CSIT321", subject_color: "#2563eb" },
          },
          {
            id: 104,
            kind: "NOTIFICATION_CAPTURED",
            created_at: "2026-12-01T12:00:03Z",
            assignment: { id: 4, title: "Quiz 3", subject_name: "CSIT321", subject_color: "#2563eb" },
          },
        ],
      },
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("sync-partial-error-banner")).toBeTruthy();
      expect(getByText("Graph API 503 Service Unavailable")).toBeTruthy();
      expect(getByText("New Task")).toBeTruthy();
      expect(getByText("Updated")).toBeTruthy();
      expect(getByText("Due Changed")).toBeTruthy();
      expect(getByText("Captured")).toBeTruthy();
      expect(getByText("PARTIAL")).toBeTruthy();
    });
  });

  it("shows reconnect banner when needs_reconnect is true and wires OAuth2 reconnect action", async () => {
    mockedGet.mockResolvedValue({
      data: {
        summary: { total_runs: 0, total_events: 0, last_sync_at: null },
        microsoft_account: {
          is_connected: true,
          teams_user_id: "ms-1",
          tenant_id: "cit-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: true,
        },
        cursors: [],
        runs: [],
        events: [],
      },
    });
    mockedConnect.mockResolvedValueOnce({
      status: "connected",
      microsoftAccount: {
        is_connected: true,
        teams_user_id: "ms-1",
        tenant_id: "cit-1",
        connected_at: "2026-12-01T12:00:00Z",
        needs_reconnect: false,
      },
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("sync-reconnect-banner")).toBeTruthy();
    });

    fireEvent.press(getByTestId("sync-reconnect-button"));

    await waitFor(() => {
      expect(mockedConnect).toHaveBeenCalledTimes(1);
      expect(
        getByText("Microsoft account reconnected. You can sync your classes now.")
      ).toBeTruthy();
    });
  });

  it("triggers manual sync, renders immediate Sync Report, and surfaces reconnect on 409", async () => {
    mockedGet.mockResolvedValue({
      data: {
        summary: { total_runs: 1, total_events: 1, last_sync_at: "2026-12-01T12:00:00Z" },
        microsoft_account: {
          is_connected: true,
          teams_user_id: "ms-1",
          tenant_id: "cit-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: false,
        },
        cursors: [],
        runs: [],
        events: [],
      },
    });
    mockedPost.mockResolvedValueOnce({
      data: {
        created_count: 1,
        updated_count: 0,
        unchanged_count: 1,
        events_emitted: 1,
        result: "PARTIAL",
        message: "Synced 1/2 class(es) (1 failed): 1 new, 0 updated, 1 up-to-date.",
      },
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("sync-now-button")).toBeTruthy();
    });

    fireEvent.press(getByTestId("sync-now-button"));

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/sync/teams/", undefined, {
        timeout: 30000,
      });
      expect(getByTestId("sync-report-banner")).toBeTruthy();
      expect(getByText("Partial Sync")).toBeTruthy();
      expect(
        getByText("Synced 1/2 class(es) (1 failed): 1 new, 0 updated, 1 up-to-date.")
      ).toBeTruthy();
    });

    // Next sync returns 409 microsoft_reconnect_required -> surfaces reconnect banner
    mockedPost.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error_code: "microsoft_reconnect_required",
          needs_reconnect: true,
          detail: "Your Microsoft session needs to be reconnected before syncing.",
        },
      },
    });

    fireEvent.press(getByTestId("sync-now-button"));

    await waitFor(() => {
      expect(getByTestId("sync-reconnect-banner")).toBeTruthy();
      expect(
        getByText("Your Microsoft session needs to be reconnected before syncing.")
      ).toBeTruthy();
    });
  });

  it("switches segmented diagnostic tabs and handles query error with retry", async () => {
    mockedGet.mockRejectedValueOnce(new Error("Network offline"));

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("sync-error-state")).toBeTruthy();
      expect(getByText("Could not load sync diagnostics")).toBeTruthy();
    });

    mockedGet.mockResolvedValueOnce({
      data: {
        summary: { total_runs: 1, total_events: 1, last_sync_at: "2026-12-01T12:00:00Z" },
        microsoft_account: {
          is_connected: true,
          teams_user_id: "ms-1",
          tenant_id: "cit-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: false,
        },
        cursors: [],
        runs: [
          {
            id: 77,
            started_at: "2026-12-01T12:00:00Z",
            finished_at: "2026-12-01T12:00:02Z",
            new_count: 1,
            updated_count: 0,
            result: "SUCCESS",
          },
        ],
        events: [
          {
            id: 201,
            kind: "ASSIGNMENT_CREATED",
            created_at: "2026-12-01T12:00:00Z",
            assignment: { id: 9, title: "Lab 9", subject_name: "CSIT321", subject_color: "#2563eb" },
          },
        ],
      },
    });

    fireEvent.press(getByTestId("sync-retry-button"));

    await waitFor(() => {
      expect(getByTestId("sync-tab-events")).toBeTruthy();
    });

    fireEvent.press(getByTestId("sync-tab-events"));

    await waitFor(() => {
      expect(getByText("Lab 9")).toBeTruthy();
    });
  });

  it("displays Student Direct Mode ACTIVE status alongside Institutional Graph status", async () => {
    mockedGetCaptureSnapshot.mockReturnValue({
      supported: true,
      permissionGranted: true,
      captureEnabled: true,
      status: "active",
      pendingCount: 0,
    });
    mockedGet.mockResolvedValueOnce({
      data: {
        summary: { total_runs: 0, total_events: 1, last_sync_at: null },
        microsoft_account: {
          is_connected: false,
          teams_user_id: "",
          tenant_id: "",
          connected_at: null,
          needs_reconnect: false,
        },
        cursors: [],
        runs: [],
        events: [
          {
            id: 301,
            kind: "NOTIFICATION_CAPTURED",
            created_at: "2026-12-01T12:00:03Z",
            assignment: {
              id: 14,
              title: "Lab 4: Binary Trees",
              subject_name: "CS 301",
              subject_color: "#0284c7",
            },
          },
        ],
      },
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("Not Connected")).toBeTruthy();
      expect(getByTestId("sync-direct-mode-row")).toBeTruthy();
      expect(getByTestId("sync-direct-mode-badge")).toBeTruthy();
      expect(getByText("Student Direct Mode")).toBeTruthy();
      expect(getByText("ACTIVE")).toBeTruthy();
      expect(getByText("Captured")).toBeTruthy();
    });
  });
});
