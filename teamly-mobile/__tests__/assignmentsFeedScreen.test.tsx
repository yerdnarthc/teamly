import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import AssignmentsFeedScreen from "../app/(tabs)/index";
import FilterBottomSheetModal from "../app/modal/filter";
import { apiClient } from "@/services/apiClient";
import { useAssignmentFilterStore } from "@/stores/assignmentFilterStore";

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => ({
  BookOpen: () => null,
  Check: () => null,
  CheckCircle: () => null,
  CheckCircle2: () => null,
  Clock: () => null,
  Plus: () => null,
  RefreshCw: () => null,
  RotateCcw: () => null,
  Search: () => null,
  SlidersHorizontal: () => null,
  X: () => null,
}));

let latestOnEndReached: (() => void) | undefined;

jest.mock("@shopify/flash-list", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const { View: RNView } = jest.requireActual<typeof import("react-native")>("react-native");

  return {
    FlashList: ({
      data,
      renderItem,
      onEndReached,
      ListFooterComponent,
    }: {
      data: unknown[];
      renderItem: ({ item, index }: { item: unknown; index: number }) => React.ReactNode;
      onEndReached?: () => void;
      ListFooterComponent?: React.ReactNode;
    }) => {
      latestOnEndReached = onEndReached;
      return ReactActual.createElement(
        RNView,
        { testID: "assignments-flash-list" },
        data.map((item, index) =>
          ReactActual.createElement(
            RNView,
            { key: String(index) },
            renderItem({ item, index })
          )
        ),
        ListFooterComponent ?? null
      );
    },
  };
});

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

const PAGE_1_ITEMS = [
  {
    id: 1,
    title: "Algorithms Lab 1",
    due_at: "2026-12-10T10:00:00Z",
    source: "MANUAL",
    status: { id: 1, code: "NOT_STARTED", label: "Not Started" },
    priority: { id: 4, code: "URGENT", rank: 4 },
    subject: { id: 10, name: "CS 301", color: "#2563eb", teams_group_id: "g1" },
    subtask_count: 5,
    completed_subtask_count: 2,
  },
];

const PAGE_2_ITEMS = [
  {
    id: 2,
    title: "Networks Homework 2",
    due_at: "2026-12-12T10:00:00Z",
    source: "TEAMS",
    status: { id: 2, code: "IN_PROGRESS", label: "In Progress" },
    priority: { id: 2, code: "MEDIUM", rank: 2 },
    subject: { id: 11, name: "CS 340", color: "#16a34a", teams_group_id: "g2" },
    subtask_count: 3,
    completed_subtask_count: 1,
  },
];

function renderWithQuery(node: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <View>{node}</View>
    </QueryClientProvider>
  );
}

describe("AssignmentsFeedScreen & FilterBottomSheetModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    latestOnEndReached = undefined;
    useAssignmentFilterStore.getState().resetAll();
  });

  it("renders paginated feed items, subtask ratios, and loads page 2 onEndReached", async () => {
    mockedGet.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: [] });
      }
      if (url === "/assignments/") {
        const page = config?.params?.page ?? 1;
        if (page === 1) {
          return Promise.resolve({
            data: {
              count: 2,
              next: "http://testserver/api/v1/assignments/?page=2",
              previous: null,
              results: PAGE_1_ITEMS,
            },
          });
        }
        return Promise.resolve({
          data: {
            count: 2,
            next: null,
            previous: "http://testserver/api/v1/assignments/?page=1",
            results: PAGE_2_ITEMS,
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { getByText, queryByText } = await renderWithQuery(<AssignmentsFeedScreen />);

    await waitFor(() => {
      expect(getByText("Algorithms Lab 1")).toBeTruthy();
    });
    expect(getByText("2 Assignments")).toBeTruthy();
    expect(getByText("2/5 subtasks")).toBeTruthy();
    expect(queryByText("Networks Homework 2")).toBeNull();

    expect(latestOnEndReached).toBeDefined();
    latestOnEndReached?.();

    await waitFor(() => {
      expect(getByText("Networks Homework 2")).toBeTruthy();
    });
    expect(getByText("1/3 subtasks")).toBeTruthy();
  });

  it("displays active filter chips and dismisses individual or all filters", async () => {
    useAssignmentFilterStore.setState({
      statusCode: "IN_PROGRESS",
      priorityCode: "URGENT",
      subjectId: null,
      sortBy: "priority",
    });

    mockedGet.mockImplementation((url: string) => {
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({
        data: { count: 0, next: null, previous: null, results: [] },
      });
    });

    const { getByText, queryByText } = await renderWithQuery(<AssignmentsFeedScreen />);

    await waitFor(() => {
      expect(getByText("In Progress")).toBeTruthy();
    });
    expect(getByText("Urgent Priority")).toBeTruthy();
    expect(getByText("Sort: Priority")).toBeTruthy();

    fireEvent.press(getByText("In Progress"));
    await waitFor(() => {
      expect(queryByText("In Progress")).toBeNull();
    });
    expect(useAssignmentFilterStore.getState().statusCode).toBeNull();

    fireEvent.press(getByText("Clear all"));
    await waitFor(() => {
      expect(queryByText("Urgent Priority")).toBeNull();
    });
    expect(useAssignmentFilterStore.getState().priorityCode).toBeNull();
    expect(useAssignmentFilterStore.getState().sortBy).toBe("due_asc");
  });

  it("updates filter store and navigates back when applying filters in modal", async () => {
    mockedGet.mockResolvedValue({
      data: [{ id: 10, name: "CS 301", color: "#2563eb" }],
    });

    const { getByText, getByTestId } = await renderWithQuery(<FilterBottomSheetModal />);

    await waitFor(() => {
      expect(getByText("CS 301")).toBeTruthy();
    });

    await fireEvent.press(getByTestId("filter-sort-priority"));
    await fireEvent.press(getByTestId("filter-priority-URGENT"));
    await fireEvent.press(getByTestId("filter-subject-10"));
    await fireEvent.press(getByTestId("filter-apply-button"));

    const state = useAssignmentFilterStore.getState();
    expect(state.sortBy).toBe("priority");
    expect(state.priorityCode).toBe("URGENT");
    expect(state.subjectId).toBe(10);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
