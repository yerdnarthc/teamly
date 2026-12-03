import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import AssistantScreen from "../app/(tabs)/assistant";
import { apiClient } from "@/services/apiClient";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: "Light", Medium: "Medium", Heavy: "Heavy" },
}));

jest.mock("lucide-react-native", () => ({
  Sparkles: () => null,
  Clock: () => null,
  Plus: () => null,
  ThumbsUp: () => null,
  ThumbsDown: () => null,
  ChevronRight: () => null,
  Brain: () => null,
  Zap: () => null,
  CheckCircle2: () => null,
  X: () => null,
  Lightbulb: () => null,
  AlertCircle: () => null,
  RotateCw: () => null,
}));

jest.mock("@shopify/flash-list", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const { View: RNView } = jest.requireActual<typeof import("react-native")>("react-native");

  return {
    FlashList: ({
      data,
      renderItem,
      ListHeaderComponent,
      ListEmptyComponent,
    }: {
      data: unknown[];
      renderItem: ({ item, index }: { item: unknown; index: number }) => React.ReactNode;
      ListHeaderComponent?: React.ReactNode;
      ListEmptyComponent?: React.ReactNode;
    }) =>
      ReactActual.createElement(
        RNView,
        { testID: "assistant-flash-list" },
        ListHeaderComponent ?? null,
        data.length > 0
          ? data.map((item, index) =>
              ReactActual.createElement(
                RNView,
                { key: String(index) },
                renderItem({ item, index })
              )
            )
          : ListEmptyComponent ?? null
      ),
  };
});

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

const BASE_WORKSPACE = {
  workspace_insights: {
    analyzed_count: 2,
    pending_analysis_count: 1,
    total_suggested_subtasks: 3,
    estimated_total_minutes: 90,
    complexity_level: "Balanced",
    study_recommendation: "Prioritize Algorithms Lab 1 before Discrete Math.",
  },
  summaries: [
    {
      id: 101,
      assignment: {
        id: 10,
        title: "Algorithms Lab 1",
        due_at: "2026-12-10T23:59:00Z",
        status: { id: 1, code: "IN_PROGRESS", label: "In Progress" },
        priority: { id: 3, code: "HIGH", rank: 3 },
        subject: { id: 1, name: "CS 301", color: "#2563eb" },
        subtask_count: 2,
        completed_subtask_count: 1,
      },
      summary: "Implement Dijkstra shortest path and compare runtime.",
      requirements: ["Implement Dijkstra"],
      deadlines: ["Dec 10, 2026"],
      suggested_subtasks: ["Draft Graph Helper", "Write Unit Tests"],
      adopted_titles: ["write unit tests"],
      complexity: "High",
      estimated_minutes: 60,
      study_tip: "Split into two 30-min sprints.",
      model: "gemini-3.5-flash-lite",
      status: "COMPLETED",
      error_message: "",
      user_rating: null,
      created_at: "2026-12-03T10:00:00Z",
    },
    {
      id: 102,
      assignment: {
        id: 11,
        title: "Discrete Math Proof",
        due_at: "2026-12-12T23:59:00Z",
        status: { id: 2, code: "NOT_STARTED", label: "Not Started" },
        priority: { id: 2, code: "MEDIUM", rank: 2 },
        subject: { id: 2, name: "MATH 204", color: "#f97316" },
        subtask_count: 0,
        completed_subtask_count: 0,
      },
      summary: "Prove induction base case and inductive step.",
      requirements: ["Complete proofs"],
      deadlines: [],
      suggested_subtasks: ["Review Induction"],
      adopted_titles: [],
      complexity: "Moderate",
      estimated_minutes: 30,
      study_tip: "Review class notes first.",
      model: "gemini-3.5-flash-lite",
      status: "COMPLETED",
      error_message: "",
      user_rating: "UP",
      created_at: "2026-12-03T09:00:00Z",
    },
  ],
  unanalyzed_assignments: [
    {
      id: 20,
      title: "Operating Systems Lab 2",
      due_at: "2026-12-15T23:59:00Z",
      status: { id: 2, code: "NOT_STARTED", label: "Not Started" },
      priority: { id: 2, code: "MEDIUM", rank: 2 },
      subject: { id: 1, name: "CS 301", color: "#2563eb" },
      subtask_count: 0,
      completed_subtask_count: 0,
    },
  ],
};

let activeQueryClient: QueryClient | null = null;

function renderAssistantScreen() {
  activeQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={activeQueryClient}>
      <View>
        <AssistantScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("AssistantScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGet.mockResolvedValue({ data: BASE_WORKSPACE });
    mockedPost.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    activeQueryClient?.clear();
    activeQueryClient = null;
  });

  it("renders workspace insights, pending carousel, course filter chips, and AI disclaimer", async () => {
    const { getAllByText, getByText, queryByText } = await renderAssistantScreen();

    await waitFor(() => {
      expect(getByText("Workload & Study Advisor")).toBeTruthy();
    });

    expect(getByText("1h 30m")).toBeTruthy();
    expect(getByText("Prioritize Algorithms Lab 1 before Discrete Math.")).toBeTruthy();
    expect(
      getByText(/AI Disclaimer: Summaries and subtask suggestions are assistive study aids/i)
    ).toBeTruthy();
    expect(getByText("Ready for AI Breakdown (1)")).toBeTruthy();
    expect(getByText("Operating Systems Lab 2")).toBeTruthy();
    expect(getByText("Algorithms Lab 1")).toBeTruthy();
    expect(getByText("Discrete Math Proof")).toBeTruthy();

    // Filter by MATH 204
    await fireEvent.press(getAllByText("MATH 204")[0]);
    await waitFor(() => {
      expect(queryByText("Algorithms Lab 1")).toBeNull();
    });
    expect(getByText("Discrete Math Proof")).toBeTruthy();

    // Reset filter
    await fireEvent.press(getByText("All Courses"));
    await waitFor(
      () => {
        expect(getByText("Algorithms Lab 1")).toBeTruthy();
      },
      { timeout: 3000 }
    );
  });

  it("handles mixed-case adopted titles and prevents rapid double-taps via adoptingKey lock", async () => {
    let resolveAdopt!: (value: unknown) => void;
    mockedPost.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAdopt = resolve;
        })
    );

    const { getAllByText, getByText } = await renderAssistantScreen();

    await waitFor(
      () => {
        expect(getByText("Algorithms Lab 1")).toBeTruthy();
      },
      { timeout: 3000 }
    );

    // "Write Unit Tests" is already in adopted_titles as lowercase "write unit tests" -> renders "Added"
    expect(getAllByText("Added").length).toBe(1);

    // Tap "Adopt" twice rapidly on "Draft Graph Helper"
    const adoptButtons = getAllByText("Adopt");
    await fireEvent.press(adoptButtons[0]);
    await fireEvent.press(adoptButtons[0]);

    // Optimistic update flips "Draft Graph Helper" to "Added" before resolveAdopt settles, with only 1 POST
    await waitFor(() => {
      expect(getAllByText("Added").length).toBe(2);
    });
    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith("/assignments/10/adopt-subtask/", {
      title: "Draft Graph Helper",
    });

    await act(async () => {
      resolveAdopt({ data: { id: 99, title: "Draft Graph Helper" } });
    });
  });

  it("coalesces rapid feedback rating taps before posting", async () => {
    const { getAllByLabelText, getByText } = await renderAssistantScreen();

    await waitFor(
      () => {
        expect(getByText("Algorithms Lab 1")).toBeTruthy();
      },
      { timeout: 3000 }
    );

    const upButtons = getAllByLabelText("Mark AI summary helpful");
    const downButtons = getAllByLabelText("Mark AI summary not helpful");

    await fireEvent.press(upButtons[0]);
    await fireEvent.press(downButtons[0]);

    expect(mockedPost).not.toHaveBeenCalled();

    await waitFor(
      () => {
        expect(mockedPost).toHaveBeenCalledTimes(1);
      },
      { timeout: 2000 }
    );
    expect(mockedPost).toHaveBeenCalledWith(
      "/assistant/summaries/101/feedback/",
      { rating: "DOWN" },
      expect.objectContaining({ signal: expect.anything() })
    );
    await waitFor(() => {
      expect(getByText("Feedback saved. Thank you!")).toBeTruthy();
    });
  });

  it("displays QUEUED and ANALYZING statuses and polls until summary transitions to COMPLETED", async () => {
    const queuedWorkspace = {
      ...BASE_WORKSPACE,
      summaries: [
        {
          ...BASE_WORKSPACE.summaries[0],
          summary: "",
          suggested_subtasks: [],
          status: "QUEUED",
        },
      ],
    };
    const analyzingWorkspace = {
      ...BASE_WORKSPACE,
      summaries: [
        {
          ...BASE_WORKSPACE.summaries[0],
          summary: "",
          suggested_subtasks: [],
          status: "ANALYZING",
        },
      ],
    };
    const completedWorkspace = {
      ...BASE_WORKSPACE,
      summaries: [
        {
          ...BASE_WORKSPACE.summaries[0],
          summary: "Polled Gemini breakdown ready.",
          status: "COMPLETED",
        },
      ],
    };

    mockedGet
      .mockResolvedValueOnce({ data: queuedWorkspace })
      .mockResolvedValueOnce({ data: analyzingWorkspace })
      .mockResolvedValue({ data: completedWorkspace });

    const { getByText, queryByText } = await renderAssistantScreen();

    await waitFor(
      () => {
        expect(getByText("Queued")).toBeTruthy();
      },
      { timeout: 3000 }
    );
    expect(getByText("Generating AI study breakdown...")).toBeTruthy();

    await waitFor(
      () => {
        expect(getByText("Analyzing...")).toBeTruthy();
      },
      { timeout: 5000 }
    );

    await waitFor(
      () => {
        expect(getByText("Polled Gemini breakdown ready.")).toBeTruthy();
      },
      { timeout: 5000 }
    );
    expect(queryByText("Queued")).toBeNull();
    expect(queryByText("Analyzing...")).toBeNull();
  }, 12000);

  it("renders error state with Try Again recovery when initial workspace fetch fails", async () => {
    mockedGet
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({ data: BASE_WORKSPACE });

    const { getByText } = await renderAssistantScreen();

    await waitFor(
      () => {
        expect(getByText("Could Not Load AI Workspace")).toBeTruthy();
      },
      { timeout: 3000 }
    );

    await fireEvent.press(getByText("Try Again"));

    await waitFor(
      () => {
        expect(getByText("Workload & Study Advisor")).toBeTruthy();
      },
      { timeout: 3000 }
    );
    expect(getByText("Breakdown coverage")).toBeTruthy();
    expect(getByText("2/3")).toBeTruthy();
  });

  it("sanitizes prohibited AI glyphs (bullets, em-dashes, arrows) in recommendations and summaries", async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        ...BASE_WORKSPACE,
        workspace_insights: {
          ...BASE_WORKSPACE.workspace_insights,
          study_recommendation:
            "• Focus on CS 301 first — it is due soon. Move from notes → practice problems.",
        },
        summaries: [
          {
            ...BASE_WORKSPACE.summaries[0],
            summary: "Implement Dijkstra — compare runtime → report findings.",
            study_tip: "• Start with graph helper — test edge cases.",
          },
        ],
      },
    });

    const { getByText, queryByText } = await renderAssistantScreen();

    await waitFor(
      () => {
        expect(getByText("Study Focus")).toBeTruthy();
      },
      { timeout: 3000 }
    );

    expect(
      getByText("Focus on CS 301 first, it is due soon.")
    ).toBeTruthy();
    expect(
      getByText("Move from notes to practice problems.")
    ).toBeTruthy();
    expect(
      getByText("Implement Dijkstra, compare runtime to report findings.")
    ).toBeTruthy();
    expect(getByText("Start with graph helper, test edge cases.")).toBeTruthy();
    expect(queryByText(/[•·—→]/)).toBeNull();
  });
});
