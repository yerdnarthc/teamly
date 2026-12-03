import React from "react";
import { View } from "react-native";
import * as dialogStore from "../src/stores/dialogStore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import NotificationHistoryScreen from "../app/notifications/history";
import { apiClient } from "@/services/apiClient";

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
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
  ArrowLeft: () => null,
  Bell: () => null,
  BellOff: () => null,
  Clock: () => null,
  CheckCircle2: () => null,
  ChevronRight: () => null,
  Mail: () => null,
  Send: () => null,
  X: () => null,
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedDelete = apiClient.delete as jest.Mock;

const SAMPLE_HISTORY = {
  summary: {
    pending_count: 2,
    delivered_count: 1,
    deadline_enabled: true,
    lead_hours: 24,
    new_assignment: true,
  },
  reminders: [
    {
      id: 11,
      remind_at: "2026-12-05T10:00:00Z",
      channel: "IN_APP",
      is_sent: false,
      assignment: {
        id: 101,
        title: "OS Kernel Lab",
        due_at: "2026-12-06T10:00:00Z",
        subject_name: "Operating Systems",
        subject_color: "#2563eb",
      },
    },
    {
      id: 12,
      remind_at: "2026-12-07T10:00:00Z",
      channel: "EMAIL",
      is_sent: false,
      assignment: {
        id: 102,
        title: "Database Normalization",
        due_at: "2026-12-08T10:00:00Z",
        subject_name: "DBMS",
        subject_color: "#16a34a",
      },
    },
  ],
  logs: [
    {
      id: 21,
      kind: "NEW_ASSIGNMENT",
      sent_at: "2026-12-03T08:00:00Z",
      assignment: {
        id: 103,
        title: "Compiler Essay",
        due_at: "2026-12-10T10:00:00Z",
        subject_name: "Compilers",
        subject_color: "#7c3aed",
      },
    },
  ],
};

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return await render(
    <QueryClientProvider client={queryClient}>
      <View>
        <NotificationHistoryScreen />
      </View>
    </QueryClientProvider>
  );
}

function expectSoftMinimalistCard(className: string | undefined) {
  const tokens = (className ?? "").split(/\s+/);
  expect(tokens).toContain("rounded-[16px]");
  expect(tokens).not.toContain("rounded-none");
  expect(tokens).not.toContain("border");
}

describe("NotificationHistoryScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders Soft Minimalist summary strip, queued reminders, and delivery logs", async () => {
    mockedGet.mockResolvedValue({ data: SAMPLE_HISTORY });

    const { getByText, getByTestId } = await renderScreen();

    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });

    expect(getByText("Queued")).toBeTruthy();
    expect(getByText("2")).toBeTruthy();
    expect(getByText("Delivered")).toBeTruthy();
    expect(getByText("1")).toBeTruthy();
    expect(getByText("Lead Time")).toBeTruthy();
    expect(getByText("24h")).toBeTruthy();

    expect(getByText("Database Normalization")).toBeTruthy();
    expect(getByText("Compiler Essay")).toBeTruthy();
    expect(getByText("24h lead")).toBeTruthy();
    expect(getByText("Scheduled Reminders (2)")).toBeTruthy();
    expect(getByText("Delivery History (1)")).toBeTruthy();

    const summaryStrip = getByTestId("notifications-summary-strip");
    for (const card of summaryStrip.props.children) {
      expectSoftMinimalistCard(card.props.className);
    }

    const segmentedFilter = getByTestId("notifications-segmented-filter");
    expectSoftMinimalistCard(segmentedFilter.props.className);
  });

  it("filters between All, Scheduled Queue, and Delivery Log tabs", async () => {
    mockedGet.mockResolvedValue({ data: SAMPLE_HISTORY });

    const { getByText, queryByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });

    fireEvent.press(getByText("Scheduled Queue"));
    await waitFor(() => {
      expect(queryByText("Compiler Essay")).toBeNull();
    });
    expect(getByText("OS Kernel Lab")).toBeTruthy();

    fireEvent.press(getByText("Delivery Log"));
    await waitFor(() => {
      expect(queryByText("OS Kernel Lab")).toBeNull();
    });
    expect(getByText("Compiler Essay")).toBeTruthy();

    fireEvent.press(getByText("All"));
    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });
    expect(getByText("Compiler Essay")).toBeTruthy();
  });

  it("optimistically dismisses a reminder and keeps remaining reminders intact", async () => {
    mockedGet
      .mockResolvedValueOnce({ data: SAMPLE_HISTORY })
      .mockResolvedValueOnce({
        data: {
          ...SAMPLE_HISTORY,
          summary: { ...SAMPLE_HISTORY.summary, pending_count: 1 },
          reminders: [SAMPLE_HISTORY.reminders[1]],
        },
      });
    mockedDelete.mockResolvedValueOnce({ status: 204 });

    const { getAllByLabelText, getByText, queryByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });

    const dismissButtons = getAllByLabelText("Dismiss scheduled reminder");
    fireEvent.press(dismissButtons[0]);

    await waitFor(() => {
      expect(mockedDelete).toHaveBeenCalledWith("/notifications/reminders/11/");
    });
    expect(queryByText("OS Kernel Lab")).toBeNull();
    expect(getByText("Database Normalization")).toBeTruthy();
    expect(getByText("Scheduled reminder dismissed.")).toBeTruthy();
  });

  it("rolls back optimistic dismissal and shows alert when API delete fails", async () => {
    const alertSpy = jest
      .spyOn(dialogStore, "showAlertDialog")
      .mockImplementation(() => {});
    mockedGet.mockResolvedValue({ data: SAMPLE_HISTORY });
    mockedDelete.mockRejectedValueOnce(new Error("Network error"));

    const { getAllByLabelText, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });

    const dismissButtons = getAllByLabelText("Dismiss scheduled reminder");
    fireEvent.press(dismissButtons[0]);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        "Error",
        "Could not dismiss reminder. Please try again."
      );
    });
    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });
    alertSpy.mockRestore();
  });

  it("renders Soft Minimalist empty states when queue and logs are empty", async () => {
    mockedGet.mockResolvedValue({
      data: {
        summary: {
          pending_count: 0,
          delivered_count: 0,
          deadline_enabled: false,
          lead_hours: 24,
          new_assignment: false,
        },
        reminders: [],
        logs: [],
      },
    });

    const { getByText, getByTestId } = await renderScreen();

    await waitFor(() => {
      expect(getByText("No Scheduled Reminders")).toBeTruthy();
    });
    expect(getByText("No notifications have been delivered yet.")).toBeTruthy();
    expect(getByText("Paused")).toBeTruthy();

    const emptyQueueCard = getByTestId("notifications-empty-queue");
    expectSoftMinimalistCard(emptyQueueCard.props.className);
  });

  it("navigates to assignment detail when tapping a reminder or delivery log", async () => {
    mockedGet.mockResolvedValue({ data: SAMPLE_HISTORY });

    const { getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("OS Kernel Lab")).toBeTruthy();
    });

    fireEvent.press(getByText("OS Kernel Lab"));
    expect(mockPush).toHaveBeenCalledWith("/assignment/101");

    fireEvent.press(getByText("Compiler Essay"));
    expect(mockPush).toHaveBeenCalledWith("/assignment/103");
  });
});
