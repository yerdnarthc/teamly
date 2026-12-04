import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DeadlinePickerCard } from "@/components/DeadlinePickerCard";

jest.mock("lucide-react-native", () => ({
  Calendar: () => null,
  ChevronDown: () => null,
  ChevronLeft: () => null,
  ChevronRight: () => null,
  Clock: () => null,
  Minus: () => null,
  Plus: () => null,
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
}));

describe("DeadlinePickerCard", () => {
  it("renders Soft Minimalist calendar, selects a day, navigates months, and closes with Done", async () => {
    const initial = new Date(2026, 11, 10, 14, 30, 0, 0);
    const onChange = jest.fn();
    const onToggleDeadline = jest.fn();

    await render(
      <DeadlinePickerCard
        hasDeadline
        onToggleDeadline={onToggleDeadline}
        value={initial}
        onChange={onChange}
        isDark={false}
      />
    );

    const card = screen.getByTestId("deadline-picker-card");
    expect(card.props.className).toContain("rounded-[16px]");
    expect(card.props.className).toContain("dark:bg-slate-900");

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-date-trigger"));
    });

    expect(screen.getByTestId("deadline-calendar-panel")).toBeTruthy();
    expect(screen.getByTestId("deadline-month-label")).toHaveTextContent(
      "December 2026"
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-day-18"));
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const picked: Date = onChange.mock.calls[0][0];
    expect(picked.getFullYear()).toBe(2026);
    expect(picked.getMonth()).toBe(11);
    expect(picked.getDate()).toBe(18);
    expect(picked.getHours()).toBe(14);
    expect(picked.getMinutes()).toBe(30);

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-month-next"));
    });
    expect(screen.getByTestId("deadline-month-label")).toHaveTextContent(
      "January 2027"
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-picker-done"));
    });
    expect(screen.queryByTestId("deadline-calendar-panel")).toBeNull();
  });

  it("renders Soft Minimalist time picker with presets, hour/minute steppers, and AM/PM toggle", async () => {
    const initial = new Date(2026, 11, 10, 9, 15, 0, 0);
    const onChange = jest.fn();

    await render(
      <DeadlinePickerCard
        hasDeadline
        onToggleDeadline={jest.fn()}
        value={initial}
        onChange={onChange}
        isDark
      />
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-time-trigger"));
    });

    expect(screen.getByTestId("deadline-time-panel")).toBeTruthy();
    expect(screen.getByTestId("deadline-hour-display").props.value).toBe("09");
    expect(screen.getByTestId("deadline-minute-display").props.value).toBe("15");

    const serialized = JSON.stringify(screen.toJSON());
    expect(serialized).toContain("min-h-[48px]");

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-hour-inc"));
    });
    expect(onChange.mock.calls[0][0].getHours()).toBe(10);

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-minute-inc"));
    });
    expect(onChange.mock.calls[1][0].getMinutes()).toBe(16);

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-period-pm"));
    });
    expect(onChange.mock.calls[2][0].getHours()).toBe(21);

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-time-preset-23-59"));
    });
    expect(onChange.mock.calls[3][0].getHours()).toBe(23);
    expect(onChange.mock.calls[3][0].getMinutes()).toBe(59);

    await act(async () => {
      const minuteInput = screen.getByTestId("deadline-minute-display");
      fireEvent(minuteInput, "focus");
      fireEvent.changeText(minuteInput, "59");
      fireEvent(minuteInput, "blur");
    });
    expect(onChange.mock.calls[4][0].getMinutes()).toBe(59);

    await act(async () => {
      const hourInput = screen.getByTestId("deadline-hour-display");
      fireEvent(hourInput, "focus");
      fireEvent.changeText(hourInput, "11");
      fireEvent(hourInput, "blur");
    });
    expect(onChange.mock.calls[5][0].getHours()).toBe(11);
  });

  it("applies quick date presets and clears deadline on switch toggle", async () => {
    const onChange = jest.fn();
    const onToggleDeadline = jest.fn();

    await render(
      <DeadlinePickerCard
        hasDeadline
        onToggleDeadline={onToggleDeadline}
        value={new Date(2026, 11, 10, 14, 0, 0, 0)}
        onChange={onChange}
        isDark={false}
      />
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("deadline-preset-1"));
    });

    expect(onToggleDeadline).toHaveBeenCalledWith(true);
    const tomorrowPicked: Date = onChange.mock.calls[0][0];
    expect(tomorrowPicked.getHours()).toBe(23);
    expect(tomorrowPicked.getMinutes()).toBe(59);

    await act(async () => {
      fireEvent(screen.getByTestId("deadline-toggle-switch"), "valueChange", false);
    });
    expect(onToggleDeadline).toHaveBeenCalledWith(false);
  });
});
