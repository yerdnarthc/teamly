import React from "react";
import { Text } from "react-native";
import { render, screen, fireEvent } from "@testing-library/react-native";
import {
  ForgotPasswordStepIndicator,
  resetStepIndicatorHistory,
} from "../src/components/ForgotPasswordStepIndicator";
import { OtpCodeInput } from "../src/components/OtpCodeInput";
import { PressableScale } from "../src/components/PressableScale";

jest.mock("expo-router", () => ({}));

describe("Forgot Password Motion & UI Components", () => {
  beforeEach(() => {
    resetStepIndicatorHistory();
  });

  it("renders ForgotPasswordStepIndicator forward and backward with accurate progressbar values", async () => {
    const { rerender } = await render(
      <ForgotPasswordStepIndicator currentStep={1} />
    );

    let bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 1, max: 3, now: 1 });
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();

    await rerender(<ForgotPasswordStepIndicator currentStep={2} />);
    bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 1, max: 3, now: 2 });
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();

    await rerender(<ForgotPasswordStepIndicator currentStep={3} />);
    bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 1, max: 3, now: 3 });
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();

    await rerender(<ForgotPasswordStepIndicator currentStep={2} />);
    bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 1, max: 3, now: 2 });
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  });

  it("renders OtpCodeInput digits, sanitizes paste, and displays error state", async () => {
    const onChange = jest.fn();
    const { rerender } = await render(
      <OtpCodeInput value="12" onChange={onChange} />
    );

    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();

    const input = screen.getByLabelText("6-digit verification code");
    await fireEvent(input, "focus");
    await fireEvent.changeText(input, "123-456");
    expect(onChange).toHaveBeenCalledWith("123456");

    await rerender(
      <OtpCodeInput
        value="123456"
        onChange={onChange}
        error="Invalid or expired verification code."
      />
    );
    expect(
      screen.getByText("Invalid or expired verification code.")
    ).toBeTruthy();
  });

  it("handles PressableScale press-in, press-out, and press", async () => {
    const onPress = jest.fn();
    await render(
      <PressableScale onPress={onPress} accessibilityLabel="Continue">
        <Text>Continue</Text>
      </PressableScale>
    );

    const btn = screen.getByRole("button", { name: "Continue" });
    await fireEvent(btn, "pressIn");
    await fireEvent(btn, "pressOut");
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
