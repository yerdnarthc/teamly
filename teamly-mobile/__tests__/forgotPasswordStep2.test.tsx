import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react-native";
import ForgotPasswordVerifyScreen from "../app/forgot-password/verify";
import { apiClient } from "../src/services/apiClient";
import { usePasswordResetStore } from "../src/stores/passwordResetStore";

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => {
  const IconStub = () => null;
  return {
    ArrowRight: IconStub,
    CheckCircle2: IconStub,
    AlertCircle: IconStub,
    RotateCcw: IconStub,
    X: IconStub,
  };
});

jest.mock("../src/services/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
  },
  registerUnauthorizedHandler: jest.fn(),
}));

const mockedPost = apiClient.post as jest.Mock;

describe("Account Recovery Step 2 (Verify 6-digit code & resend)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-30T00:00:00Z"));
    usePasswordResetStore.setState({
      identifier: "student@school.edu",
      resetToken: null,
      resendAvailableAt: new Date("2026-11-30T00:01:00Z").getTime(),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("redirects back to /forgot-password if identifier is missing from memory", async () => {
    usePasswordResetStore.setState({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
    });

    await render(<ForgotPasswordVerifyScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/forgot-password");
    });
    expect(screen.queryByText("Step 2 of 3")).toBeNull();
  });

  it("renders Step 2 of 3, sanitizes 6-digit paste, and validates incomplete codes", async () => {
    await render(<ForgotPasswordVerifyScreen />);

    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
    expect(screen.getByText(/student@school\.edu/)).toBeTruthy();

    const otpInput = screen.getByLabelText("6-digit verification code");
    await fireEvent.changeText(otpInput, "12-3a");
    expect(otpInput.props.value).toBe("123");

    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );

    expect(
      await screen.findByText("Enter the 6-digit verification code.")
    ).toBeTruthy();
    expect(mockedPost).not.toHaveBeenCalled();

    await fireEvent.changeText(otpInput, "123-456");
    expect(otpInput.props.value).toBe("123456");
  });

  it("submits valid 6-digit code, stores resetToken in memory, and navigates to /forgot-password/reset", async () => {
    mockedPost.mockResolvedValueOnce({
      data: { reset_token: "opaque-token-xyz" },
    });

    await render(<ForgotPasswordVerifyScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("6-digit verification code"),
      "654321"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/auth/password-reset/verify/", {
        identifier: "student@school.edu",
        code: "654321",
      });
    });

    expect(mockPush).toHaveBeenCalledWith("/forgot-password/reset");
    expect(usePasswordResetStore.getState().resetToken).toBe(
      "opaque-token-xyz"
    );
  });

  it("displays API error banners for invalid/expired code (400) and throttling (429)", async () => {
    mockedPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { detail: "Invalid or expired verification code." },
      },
    });

    await render(<ForgotPasswordVerifyScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("6-digit verification code"),
      "111111"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );

    expect(
      await screen.findByText("Invalid or expired verification code.")
    ).toBeTruthy();

    mockedPost.mockRejectedValueOnce({
      response: { status: 429, data: { detail: "Throttled" } },
    });
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );

    expect(
      await screen.findByText(
        "Too many verification attempts. Please wait a bit and try again."
      )
    ).toBeTruthy();
  });

  it("counts down 60s, enables Resend code, clears stale OTP/error, and resets timer", async () => {
    mockedPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { detail: "Invalid or expired verification code." },
      },
    });
    mockedPost.mockResolvedValueOnce({
      data: { detail: "Code sent." },
    });

    await render(<ForgotPasswordVerifyScreen />);

    expect(screen.getByText("Resend code in 60s")).toBeTruthy();

    const otpInput = screen.getByLabelText("6-digit verification code");
    await fireEvent.changeText(otpInput, "999999");
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );
    expect(
      await screen.findByText("Invalid or expired verification code.")
    ).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });

    const resendBtn = await screen.findByText("Resend code");
    await fireEvent.press(resendBtn);

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/auth/password-reset/request/", {
        identifier: "student@school.edu",
      });
    });

    expect(otpInput.props.value).toBe("");
    expect(
      screen.queryByText("Invalid or expired verification code.")
    ).toBeNull();
    expect(await screen.findByText("Resend code in 60s")).toBeTruthy();
  });
});
