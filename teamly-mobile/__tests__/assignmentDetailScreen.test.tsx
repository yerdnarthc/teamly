import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import AssignmentDetailScreen from "../app/assignment/[id]";
import { apiClient } from "@/services/apiClient";
import * as dialogStore from "@/stores/dialogStore";

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "50" }),
  useRouter: () => ({ back: mockBack, push: mockPush }),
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

jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn().mockResolvedValue({ type: "opened" }),
}));

jest.mock("lucide-react-native", () => ({
  ArrowDown: () => null,
  ArrowLeft: () => null,
  ArrowUp: () => null,
  Calendar: () => null,
  Check: () => null,
  CheckCircle2: () => null,
  Circle: () => null,
  ExternalLink: () => null,
  FileText: () => null,
  MoreHorizontal: () => null,
  Pencil: () => null,
  Plus: () => null,
  Sparkles: () => null,
  Trash2: () => null,
  X: () => null,
}));

jest.mock("@/services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;
const mockedPatch = apiClient.patch as jest.Mock;
const mockedDelete = apiClient.delete as jest.Mock;

const BASE_ASSIGNMENT = {
  id: 50,
  title: "Operating Systems Lab",
  instructions: "Implement round-robin scheduler.",
  due_at: "2026-12-18T23:59:00Z",
  source: "MANUAL",
  teams_url: "",
  status: { id: 1, code: "IN_PROGRESS", label: "In Progress" },
  priority: { id: 3, code: "HIGH", rank: 3 },
  subject: { id: 10, name: "CS 320", color: "#2563eb" },
  subtasks: [
    { id: 101, title: "Read starter code", is_done: false, sort_order: 0 },
    { id: 102, title: "Write unit tests", is_done: true, sort_order: 1 },
  ],
  attachments: [],
  ai_summary: null,
};

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <View>
        <AssignmentDetailScreen />
      </View>
    </QueryClientProvider>
  );
}

describe("AssignmentDetailScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGet.mockResolvedValue({ data: BASE_ASSIGNMENT });
    mockedPost.mockResolvedValue({ data: {} });
    mockedPatch.mockResolvedValue({ data: {} });
    mockedDelete.mockResolvedValue({ data: {} });
  });

  it("renders hero summary progress bar, switches workspace tabs, and triggers expo-haptics on toggle", async () => {
    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("Operating Systems Lab")).toBeTruthy();
    });
    expect(getByTestId("study-progress-bar")).toBeTruthy();
    expect(getByTestId("subtask-ratio-badge").props.children.join("")).toBe("1/2");

    await fireEvent.press(getByTestId("subtask-toggle-101"));
    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/assignments/subtasks/101/toggle/");
    });
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    // Switch to Brief tab
    await fireEvent.press(getByTestId("detail-tab-brief"));
    await waitFor(() => {
      expect(getByText("Original Instructions")).toBeTruthy();
      expect(getByText("Implement round-robin scheduler.")).toBeTruthy();
    });

    // Switch to AI Tutor tab
    await fireEvent.press(getByTestId("detail-tab-ai"));
    await waitFor(() => {
      expect(getByText("AI Study Assistant")).toBeTruthy();
    });

    // Switch back to Checklist tab
    await fireEvent.press(getByTestId("detail-tab-checklist"));
    await waitFor(() => {
      expect(getByTestId("add-subtask-input")).toBeTruthy();
    });
  });

  it("supports frame-0 manual subtask add, expandable tray rename, bulk reorder, and delete", async () => {
    mockedPost.mockResolvedValueOnce({
      data: { id: 103, title: "Benchmark latency", is_done: false, sort_order: 2 },
    });

    const { getByTestId, getByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("Read starter code")).toBeTruthy();
    });

    // Add manual subtask (updates UI & ratio counter optimistically on frame 0)
    await fireEvent.changeText(getByTestId("add-subtask-input"), "Benchmark latency");
    await fireEvent.press(getByTestId("add-subtask-button"));
    await waitFor(() => {
      expect(getByText("Benchmark latency")).toBeTruthy();
      expect(getByTestId("subtask-ratio-badge").props.children.join("")).toBe("1/3");
      expect(mockedPost).toHaveBeenCalledWith("/assignments/50/subtasks/", {
        title: "Benchmark latency",
      });
    });

    // Expand action tray for subtask 101 and rename it
    await fireEvent.press(getByTestId("subtask-actions-101"));
    await fireEvent.press(getByTestId("subtask-edit-101"));
    await fireEvent.changeText(getByTestId("subtask-edit-input-101"), "Review starter code");
    await fireEvent.press(getByTestId("subtask-save-101"));
    await waitFor(() => {
      expect(mockedPatch).toHaveBeenCalledWith("/assignments/subtasks/101/", {
        title: "Review starter code",
      });
    });

    // Expand action tray for subtask 102 and reorder up via bulk reorder endpoint
    await fireEvent.press(getByTestId("subtask-actions-102"));
    await fireEvent.press(getByTestId("subtask-up-102"));
    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/assignments/50/subtasks/reorder/", {
        subtask_ids: [102, 101, 103],
      });
    });

    // Expand action tray for subtask 101 and delete it
    await fireEvent.press(getByTestId("subtask-actions-101"));
    await fireEvent.press(getByTestId("subtask-delete-101"));
    await waitFor(() => {
      expect(mockedDelete).toHaveBeenCalledWith("/assignments/subtasks/101/");
    });
  });

  it("renders read-only Teams attachments and updated instructions in the Brief tab and opens HTTP links in-app", async () => {
    const mockedOpenBrowser = WebBrowser.openBrowserAsync as jest.Mock;
    mockedOpenBrowser.mockResolvedValue({ type: "opened" });
    const alertSpy = jest
      .spyOn(dialogStore, "showAlertDialog")
      .mockImplementation(() => {});

    mockedGet.mockResolvedValueOnce({
      data: {
        ...BASE_ASSIGNMENT,
        source: "TEAMS",
        instructions:
          "Implement round-robin scheduler.\n\n[Rev 2] Clarification: Include complexity analysis.",
        attachments: [
          {
            id: 201,
            label: "Updated_Grading_Rubric.pdf",
            url_or_drive_id:
              "https://university.sharepoint.com/sites/shared/Updated_Grading_Rubric_a1-r2.pdf",
            kind: "RUBRIC",
            added_by: "TEAMS",
          },
          {
            id: 202,
            label: "Starter_Repo_Id",
            url_or_drive_id: "drive-item-999",
            kind: "LINK",
            added_by: "TEAMS",
          },
        ],
      },
    });

    const { getByTestId, getByText, getAllByText } = await renderScreen();

    await waitFor(() => {
      expect(getByText("Operating Systems Lab")).toBeTruthy();
    });

    await fireEvent.press(getByTestId("detail-tab-brief"));

    await waitFor(() => {
      expect(getByText(/\[Rev 2\] Clarification: Include complexity analysis\./)).toBeTruthy();
      expect(getByTestId("assignment-attachments-section")).toBeTruthy();
      expect(getByText("Updated_Grading_Rubric.pdf")).toBeTruthy();
      expect(getByText("Rubric")).toBeTruthy();
      expect(getAllByText("Read-only")).toHaveLength(2);
      expect(getByText("Starter_Repo_Id")).toBeTruthy();
    });

    await fireEvent.press(getByTestId("attachment-item-201"));
    expect(mockedOpenBrowser).toHaveBeenCalledWith(
      "https://university.sharepoint.com/sites/shared/Updated_Grading_Rubric_a1-r2.pdf"
    );

    await fireEvent.press(getByTestId("attachment-item-202"));
    expect(mockedOpenBrowser).toHaveBeenCalledTimes(1);

    mockedOpenBrowser.mockRejectedValueOnce(new Error("Browser unavailable"));
    await fireEvent.press(getByTestId("attachment-item-201"));
    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        "Unable to Open Attachment",
        "Check your connection or open this resource directly in Microsoft Teams."
      );
    });

    alertSpy.mockRestore();
  });
});
