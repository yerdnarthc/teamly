import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import EditAssignmentScreen from "../app/assignment/[id]/edit";
import { apiClient } from "@/services/apiClient";

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockId = "42";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  useRouter: () => ({ back: mockBack, replace: mockReplace }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => ({
  AlertCircle: () => null,
  ArrowLeft: () => null,
  Calendar: () => null,
  Check: () => null,
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronRight: () => null,
  Clock: () => null,
  Info: () => null,
  Minus: () => null,
  Plus: () => null,
  Trash2: () => null,
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPatch = apiClient.patch as jest.Mock;

const SUBJECTS = [
  { id: 10, name: "CS 301", color: "#2563eb" },
  { id: 20, name: "CS 340", color: "#16a34a" },
];

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <View>
        <EditAssignmentScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("EditAssignmentScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("enforces TEAMS External Source Data as read-only and submits only Teamly-Managed Data", async () => {
    mockId = "42";
    mockedGet.mockImplementation((url: string) => {
      if (url === "/assignments/42/") {
        return Promise.resolve({
          data: {
            id: 42,
            title: "Teams Midterm Project",
            instructions: "Submit PDF on Teams.",
            due_at: "2026-12-20T23:59:00Z",
            source: "TEAMS",
            status: { id: 1, code: "NOT_STARTED", label: "Not Started" },
            priority: { id: 2, code: "MEDIUM", rank: 2 },
            subject: { id: 10, name: "CS 301", color: "#2563eb" },
          },
        });
      }
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: SUBJECTS });
      }
      return Promise.resolve({ data: {} });
    });
    mockedPatch.mockResolvedValue({ data: { id: 42 } });

    const { getAllByText, getByTestId, getByText, queryByTestId } =
      await renderScreen();

    await waitFor(() => {
      expect(getByText("Teams Midterm Project")).toBeTruthy();
    });

    expect(getAllByText("Synced (Read-only)")).toHaveLength(3);
    expect(queryByTestId("edit-title-input")).toBeNull();
    expect(queryByTestId("edit-instructions-input")).toBeNull();

    await fireEvent.press(getByTestId("edit-status-IN_PROGRESS"));
    await fireEvent.press(getByTestId("edit-priority-URGENT"));
    await fireEvent.press(getByTestId("edit-subject-20"));
    await fireEvent.press(getByTestId("edit-save-button"));

    await waitFor(() => {
      expect(mockedPatch).toHaveBeenCalledWith("/assignments/42/", {
        subject_id: 20,
        status_code: "IN_PROGRESS",
        priority_code: "URGENT",
      });
    });

    const sentPayload = mockedPatch.mock.calls[0][1];
    expect(sentPayload).not.toHaveProperty("title");
    expect(sentPayload).not.toHaveProperty("instructions");
    expect(sentPayload).not.toHaveProperty("due_at");
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("allows editing title and instructions on MANUAL assignments", async () => {
    mockId = "43";
    mockedGet.mockImplementation((url: string) => {
      if (url === "/assignments/43/") {
        return Promise.resolve({
          data: {
            id: 43,
            title: "Manual Study Plan",
            instructions: "Read chapter 5.",
            due_at: null,
            source: "MANUAL",
            status: { id: 1, code: "NOT_STARTED", label: "Not Started" },
            priority: { id: 2, code: "MEDIUM", rank: 2 },
            subject: null,
          },
        });
      }
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: SUBJECTS });
      }
      return Promise.resolve({ data: {} });
    });
    mockedPatch.mockResolvedValue({ data: { id: 43 } });

    const { getByTestId, queryAllByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("edit-title-input")).toBeTruthy();
    });

    expect(queryAllByText("Synced (Read-only)")).toHaveLength(0);

    fireEvent.changeText(getByTestId("edit-title-input"), "Updated Study Plan");
    await fireEvent.press(getByTestId("edit-save-button"));

    await waitFor(() => {
      expect(mockedPatch).toHaveBeenCalledWith(
        "/assignments/43/",
        expect.objectContaining({
          title: "Updated Study Plan",
          instructions: "Read chapter 5.",
          due_at: null,
        })
      );
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
