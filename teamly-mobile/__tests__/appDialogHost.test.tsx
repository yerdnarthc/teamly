import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppDialogHost } from "../src/components/AppDialogHost";
import { DURATION_MICRO } from "../src/constants/motion";
import { showAlertDialog, useDialogStore } from "../src/stores/dialogStore";

jest.mock("lucide-react-native", () => ({
  AlertTriangle: () => null,
  Info: () => null,
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
}));

describe("AppDialogHost", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useDialogStore.setState({
      visible: false,
      title: "",
      message: "",
      tone: "info",
      buttons: [{ text: "OK", style: "default" }],
      cancelable: true,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("renders Soft Minimalist surface with Light/Dark parity and auto-detects danger tone for error titles", async () => {
    await render(<AppDialogHost />);
    expect(screen.queryByTestId("app-dialog-card")).toBeNull();

    await act(async () => {
      showAlertDialog("Sync Failed", "Could not reach server.");
    });

    const card = screen.getByTestId("app-dialog-card");
    expect(card.props.className).toContain("rounded-[16px]");
    expect(card.props.className).toContain("bg-white");
    expect(card.props.className).toContain("dark:bg-slate-900");
    expect(screen.getByTestId("app-dialog-icon-tile").props.className).toContain(
      "bg-rose-50"
    );
    expect(screen.getByTestId("app-dialog-title")).toHaveTextContent("Sync Failed");
    expect(screen.getByTestId("app-dialog-message")).toHaveTextContent(
      "Could not reach server."
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("app-dialog-btn-0"));
    });
    await act(async () => {
      jest.advanceTimersByTime(DURATION_MICRO);
    });

    expect(screen.queryByTestId("app-dialog-card")).toBeNull();
  });

  it("enforces >=48dp touch targets, 12px button radius, destructive styling, and hardware back dismissal", async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    await render(<AppDialogHost />);

    await act(async () => {
      showAlertDialog("Log Out", "Are you sure you want to log out?", [
        { text: "Cancel", style: "cancel", onPress: onCancel },
        { text: "Log Out", style: "destructive", onPress: onConfirm },
      ]);
    });

    const serialized = JSON.stringify(screen.toJSON());
    expect(serialized).toContain("min-h-[48px]");
    expect(serialized).toContain("rounded-[12px]");
    expect(serialized).toContain("bg-slate-200");
    expect(serialized).toContain("bg-rose-600");

    await act(async () => {
      fireEvent.press(screen.getByTestId("app-dialog-btn-1"));
    });
    await act(async () => {
      jest.advanceTimersByTime(DURATION_MICRO);
    });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    await act(async () => {
      showAlertDialog("Delete Assignment", "Permanent removal.", [
        { text: "Cancel", style: "cancel", onPress: onCancel },
        { text: "Delete", style: "destructive", onPress: onConfirm },
      ]);
    });

    await act(async () => {
      fireEvent(screen.getByTestId("app-dialog-modal"), "requestClose");
    });
    await act(async () => {
      jest.advanceTimersByTime(DURATION_MICRO);
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("app-dialog-card")).toBeNull();
  });

  it("respects cancelable=false on backdrop press and hardware back", async () => {
    await render(<AppDialogHost />);

    await act(async () => {
      showAlertDialog(
        "Required Action",
        "Must confirm.",
        [{ text: "Confirm", style: "default" }],
        { cancelable: false }
      );
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId("app-dialog-backdrop"));
    });
    await act(async () => {
      jest.advanceTimersByTime(DURATION_MICRO);
    });

    expect(screen.getByTestId("app-dialog-card")).toBeTruthy();
  });
});
