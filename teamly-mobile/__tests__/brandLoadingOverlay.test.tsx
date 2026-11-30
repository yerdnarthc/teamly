import React from "react";
import { render, screen, act } from "@testing-library/react-native";
import * as Reanimated from "react-native-reanimated";
import { BrandLoadingOverlay } from "../src/components/BrandLoadingOverlay";
import { DURATION_SPLASH_EXIT } from "../src/constants/motion";
import { useLoadingOverlayStore } from "../src/stores/loadingOverlayStore";

describe("BrandLoadingOverlay", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useLoadingOverlayStore.setState({
      visible: false,
      reason: null,
      isReady: false,
      shownAt: Date.now(),
      minDurationMs: 750,
      maxDurationMs: 2200,
      triggerId: 0,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("renders logo only on cold launch and dismisses after markReady('launch') and minDurationMs", async () => {
    useLoadingOverlayStore.setState({
      visible: true,
      reason: "launch",
      isReady: false,
      shownAt: Date.now(),
      minDurationMs: 750,
      maxDurationMs: 2200,
      triggerId: 1,
    });

    await render(<BrandLoadingOverlay />);

    const overlay = screen.getByTestId("brand-loading-screen");
    expect(overlay).toBeTruthy();
    expect(screen.getByLabelText("Teamly logo")).toBeTruthy();
    expect(screen.queryByText(/loading/i)).toBeNull();
    expect(screen.queryByText(/teamly/i)).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      useLoadingOverlayStore.getState().markReady("launch");
    });
    // Still within minDurationMs (750ms total -> 450ms left)
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    // Pass remaining minDurationMs (50ms) + exit duration (280ms)
    await act(async () => {
      jest.advanceTimersByTime(50 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("flashes on resume and auto-dismisses after 650ms + exit duration", async () => {
    await render(<BrandLoadingOverlay />);
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();

    await act(async () => {
      useLoadingOverlayStore.getState().show("resume");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(649);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("holds sign-in overlay until markReady('sign-in') + minDurationMs", async () => {
    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-in");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(800);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      useLoadingOverlayStore.getState().markReady("sign-in");
    });
    await act(async () => {
      jest.advanceTimersByTime(DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("auto-dismisses sign-in overlay at the 1600ms max ceiling if markReady never arrives", async () => {
    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-in");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1599);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("holds sign-out overlay until markReady('sign-out') + 650ms and respects 1400ms max ceiling", async () => {
    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-out");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(300);
      useLoadingOverlayStore.getState().markReady("sign-out");
    });
    await act(async () => {
      jest.advanceTimersByTime(349);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();

    // Verify 1400ms max ceiling when markReady('sign-out') never fires
    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-out");
    });
    await act(async () => {
      jest.advanceTimersByTime(1399);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("renders and dismisses cleanly when reduced motion is enabled", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);

    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("resume");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(650 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });
});
