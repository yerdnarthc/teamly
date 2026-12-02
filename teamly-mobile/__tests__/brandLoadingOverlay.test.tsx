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
      minDurationMs: 120,
      maxDurationMs: 800,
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
      minDurationMs: 120,
      maxDurationMs: 800,
      triggerId: 1,
    });

    await render(<BrandLoadingOverlay />);

    const overlay = screen.getByTestId("brand-loading-screen");
    expect(overlay).toBeTruthy();
    expect(screen.getByLabelText("Teamly logo")).toBeTruthy();
    expect(screen.queryByText(/loading/i)).toBeNull();
    expect(screen.queryByText(/teamly/i)).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(60);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      useLoadingOverlayStore.getState().markReady("launch");
    });
    await act(async () => {
      jest.advanceTimersByTime(40);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(20 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("flashes on resume and auto-dismisses after 120ms + exit duration", async () => {
    await render(<BrandLoadingOverlay />);
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();

    await act(async () => {
      useLoadingOverlayStore.getState().show("resume");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(119);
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
      jest.advanceTimersByTime(200);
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

  it("auto-dismisses sign-in overlay at the 600ms max ceiling if markReady never arrives", async () => {
    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-in");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(599);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });

  it("holds sign-out overlay until markReady('sign-out') + 120ms and respects 600ms max ceiling", async () => {
    await render(<BrandLoadingOverlay />);

    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-out");
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(60);
      useLoadingOverlayStore.getState().markReady("sign-out");
    });
    await act(async () => {
      jest.advanceTimersByTime(59);
    });
    expect(screen.getByTestId("brand-loading-screen")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();

    // Verify 600ms max ceiling when markReady('sign-out') never fires
    await act(async () => {
      useLoadingOverlayStore.getState().show("sign-out");
    });
    await act(async () => {
      jest.advanceTimersByTime(599);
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
      jest.advanceTimersByTime(120 + DURATION_SPLASH_EXIT);
    });
    expect(screen.queryByTestId("brand-loading-screen")).toBeNull();
  });
});
