import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { CaptureToastBanner } from "../src/components/CaptureToastBanner";
import { useCaptureToastStore } from "../src/stores/captureToastStore";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("lucide-react-native", () => ({
  BellRing: () => null,
  CalendarClock: () => null,
  X: () => null,
}));

describe("CaptureToastBanner", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCaptureToastStore.getState().clear();
  });

  afterEach(() => {
    jest.useRealTimers();
    useCaptureToastStore.getState().clear();
  });

  it("renders nothing when the toast queue is empty", async () => {
    const { queryByTestId } = await render(<CaptureToastBanner />);
    expect(queryByTestId("capture-toast-banner")).toBeNull();
  });

  it("renders created toast and navigates to assignment details on tap", async () => {
    useCaptureToastStore.getState().enqueue({
      kind: "created",
      assignmentId: 42,
      title: "Lab 4: Binary Trees",
      subjectName: "CS 301",
      dueAt: "2026-11-20T23:59:00Z",
    });

    const { getByText, getByTestId, queryByTestId } = await render(
      <CaptureToastBanner />
    );

    expect(getByText("ASSIGNMENT CAPTURED")).toBeTruthy();
    expect(getByText("Lab 4: Binary Trees")).toBeTruthy();
    expect(getByText(/CS 301 · Due /)).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId("capture-toast-banner"));
    });

    expect(mockPush).toHaveBeenCalledWith("/assignment/42");
    expect(queryByTestId("capture-toast-banner")).toBeNull();
  });

  it("renders updated toast, supports manual dismiss, and auto-dismisses to the next queued toast after 5000ms", async () => {
    jest.useFakeTimers();

    useCaptureToastStore.getState().enqueue({
      kind: "updated",
      assignmentId: 42,
      title: "Lab 4: Binary Trees",
      subjectName: "CS 301",
      dueAt: "2026-11-25T17:00:00Z",
    });
    useCaptureToastStore.getState().enqueue({
      kind: "created",
      assignmentId: 99,
      title: "Problem Set 5",
      subjectName: "MATH 202",
      dueAt: null,
    });

    const { getByText, getByTestId, queryByTestId } = await render(
      <CaptureToastBanner />
    );

    expect(getByText("DEADLINE SHIFTED")).toBeTruthy();
    expect(getByText("+1")).toBeTruthy();
    expect(getByText(/CS 301 · Now due /)).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(getByText("ASSIGNMENT CAPTURED")).toBeTruthy();
    expect(getByText("Problem Set 5")).toBeTruthy();
    expect(getByText("MATH 202")).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId("capture-toast-dismiss"));
    });

    expect(mockPush).not.toHaveBeenCalled();
    expect(queryByTestId("capture-toast-banner")).toBeNull();
  });
});
