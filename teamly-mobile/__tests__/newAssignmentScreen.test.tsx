import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import NewAssignmentScreen from "../app/assignment/new";
import { apiClient } from "@/services/apiClient";

const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success" },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => ({
  Calendar: () => null,
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronRight: () => null,
  Clock: () => null,
  Minus: () => null,
  Plus: () => null,
  X: () => null,
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <View>
        <NewAssignmentScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("NewAssignmentScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGet.mockResolvedValue({ data: [] });
  });

  it("propagates Soft Minimalist deadline selection into the assignment POST payload", async () => {
    mockedPost.mockResolvedValue({ data: { id: 99, title: "Lab Report" } });

    const { getByPlaceholderText, getByTestId, getByText } =
      await renderScreen();

    await waitFor(() => {
      expect(getByTestId("deadline-toggle-switch")).toBeTruthy();
    });

    await act(async () => {
      fireEvent(getByTestId("deadline-toggle-switch"), "valueChange", true);
    });

    await waitFor(() => {
      expect(getByTestId("deadline-time-trigger")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.changeText(
        getByPlaceholderText("e.g. Chapter 4 Lab Exercise"),
        "Lab Report"
      );
      fireEvent.press(getByTestId("deadline-preset-1"));
      fireEvent.press(getByTestId("deadline-time-trigger"));
    });

    await waitFor(() => {
      expect(getByTestId("deadline-time-preset-17-0")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId("deadline-time-preset-17-0"));
    });

    await act(async () => {
      fireEvent.press(getByText("Create Assignment"));
    });

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledTimes(1);
    });

    const [url, payload] = mockedPost.mock.calls[0];
    expect(url).toBe("/assignments/");
    expect(payload.title).toBe("Lab Report");
    expect(typeof payload.due_at).toBe("string");
    const parsed = new Date(payload.due_at);
    expect(parsed.getHours()).toBe(17);
    expect(parsed.getMinutes()).toBe(0);
  });

  it("submits due_at=null when deadline toggle is cleared", async () => {
    mockedPost.mockResolvedValue({ data: { id: 100, title: "Quick Reading" } });

    const { getByPlaceholderText, getByTestId, getByText } =
      await renderScreen();

    await waitFor(() => {
      expect(getByTestId("deadline-toggle-switch")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.changeText(
        getByPlaceholderText("e.g. Chapter 4 Lab Exercise"),
        "Quick Reading"
      );
      fireEvent(getByTestId("deadline-toggle-switch"), "valueChange", false);
    });

    await act(async () => {
      fireEvent.press(getByText("Create Assignment"));
    });

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith(
        "/assignments/",
        expect.objectContaining({
          title: "Quick Reading",
          due_at: null,
        })
      );
    });
  });
});
