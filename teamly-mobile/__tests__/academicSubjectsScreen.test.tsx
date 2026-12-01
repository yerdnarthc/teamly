import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import AcademicSubjectsScreen from "../app/academic/index";
import { apiClient } from "@/services/apiClient";
import { useAssignmentFilterStore } from "@/stores/assignmentFilterStore";

const mockBack = jest.fn();
const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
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
  BookOpen: () => null,
  Calendar: () => null,
  ChevronRight: () => null,
  GraduationCap: () => null,
  Layers: () => null,
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

const TERM_1 = {
  id: 1,
  name: "1st Sem 2026",
  starts_on: "2026-01-12",
  ends_on: "2026-05-22",
  is_active: true,
  subject_count: 1,
};

const TERM_2 = {
  id: 2,
  name: "Summer 2026",
  starts_on: "2026-06-01",
  ends_on: "2026-07-31",
  is_active: false,
  subject_count: 1,
};

const TERM_EMPTY = {
  id: 3,
  name: "2nd Sem 2026",
  starts_on: "2026-08-15",
  ends_on: "2026-12-15",
  is_active: false,
  subject_count: 0,
};

const SUBJECTS = [
  {
    id: 10,
    name: "CSIT321 - Apps Dev",
    color: "#2563eb",
    teams_group_id: "cls-321",
    term: TERM_1,
    assignment_count: 6,
    active_assignment_count: 2,
  },
  {
    id: 20,
    name: "CSIT340 - Networks",
    color: "#10b981",
    teams_group_id: "cls-340",
    term: TERM_2,
    assignment_count: 4,
    active_assignment_count: 1,
  },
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
        <AcademicSubjectsScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("AcademicSubjectsScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAssignmentFilterStore.setState({
      statusCode: null,
      priorityCode: null,
      subjectId: null,
    });
  });

  it("renders subjects, active/total counts, and switches term filter chips", async () => {
    mockedGet.mockImplementation((url: string) => {
      if (url === "/academic/terms/") {
        return Promise.resolve({ data: [TERM_1, TERM_2, TERM_EMPTY] });
      }
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: SUBJECTS });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { getByTestId, getByText, queryByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("CSIT321 - Apps Dev")).toBeTruthy();
      expect(getByText("CSIT340 - Networks")).toBeTruthy();
      expect(getByText("2 active")).toBeTruthy();
      expect(getByText("6 total")).toBeTruthy();
      expect(getByText("1 active")).toBeTruthy();
      expect(getByText("4 total")).toBeTruthy();
    });

    // Filter to Term 1 via filter chip
    fireEvent.press(getByTestId("term-filter-1"));
    await waitFor(() => {
      expect(getByText("CSIT321 - Apps Dev")).toBeTruthy();
      expect(queryByText("CSIT340 - Networks")).toBeNull();
    });

    // Filter to empty Term 3 -> shows term empty state + reset button
    fireEvent.press(getByTestId("term-filter-3"));
    await waitFor(() => {
      expect(getByTestId("academic-empty-state")).toBeTruthy();
      expect(getByText("No subjects in this term")).toBeTruthy();
    });

    // Reset back to All Terms via reset button, then verify term-filter-all chip directly
    fireEvent.press(getByTestId("academic-reset-term-button"));
    await waitFor(() => {
      expect(getByText("CSIT321 - Apps Dev")).toBeTruthy();
      expect(getByText("CSIT340 - Networks")).toBeTruthy();
    });

    fireEvent.press(getByTestId("term-filter-2"));
    await waitFor(() => {
      expect(queryByText("CSIT321 - Apps Dev")).toBeNull();
      expect(getByText("CSIT340 - Networks")).toBeTruthy();
    });

    fireEvent.press(getByTestId("term-filter-all"));
    await waitFor(() => {
      expect(getByText("CSIT321 - Apps Dev")).toBeTruthy();
      expect(getByText("CSIT340 - Networks")).toBeTruthy();
    });
  });

  it("shows empty state when user has no enrolled subjects", async () => {
    mockedGet.mockImplementation((url: string) => {
      if (url === "/academic/terms/") return Promise.resolve({ data: [] });
      if (url === "/academic/subjects/") return Promise.resolve({ data: [] });
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("academic-empty-state")).toBeTruthy();
      expect(getByText("No enrolled subjects found")).toBeTruthy();
    });
  });

  it("sets assignment filter store and navigates to assignments tab on course press", async () => {
    mockedGet.mockImplementation((url: string) => {
      if (url === "/academic/terms/") return Promise.resolve({ data: [TERM_1] });
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: [SUBJECTS[0]] });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { getByTestId } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("subject-card-10")).toBeTruthy();
    });

    fireEvent.press(getByTestId("subject-card-10"));

    expect(useAssignmentFilterStore.getState().subjectId).toBe(10);
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("shows error state with retry button when academic queries fail", async () => {
    mockedGet.mockRejectedValue(new Error("Server unreachable"));

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByTestId("academic-error-state")).toBeTruthy();
      expect(getByText("Could not load academic catalog")).toBeTruthy();
    });

    mockedGet.mockImplementation((url: string) => {
      if (url === "/academic/terms/") return Promise.resolve({ data: [TERM_1] });
      if (url === "/academic/subjects/") {
        return Promise.resolve({ data: [SUBJECTS[0]] });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    fireEvent.press(getByTestId("academic-retry-button"));

    await waitFor(() => {
      expect(getByText("CSIT321 - Apps Dev")).toBeTruthy();
    });
  });
});
