import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react-native";
import ForgotPasswordRequestScreen from "../app/forgot-password/index";
import ForgotPasswordVerifyScreen from "../app/forgot-password/verify";
import ForgotPasswordResetScreen from "../app/forgot-password/reset";
import LoginScreen from "../app/login";
import { apiClient } from "../src/services/apiClient";
import { usePasswordResetStore } from "../src/stores/passwordResetStore";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    dismissTo: mockDismissTo,
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => {
  const IconStub = () => null;
  return {
    Mail: IconStub,
    User: IconStub,
    Lock: IconStub,
    ArrowRight: IconStub,
    CheckCircle2: IconStub,
    AlertCircle: IconStub,
    RotateCcw: IconStub,
    Eye: IconStub,
    EyeOff: IconStub,
    X: IconStub,
  };
});

jest.mock("../src/services/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
  },
  isPublicAuthRequest: jest.fn(() => true),
  registerUnauthorizedHandler: jest.fn(),
}));

const mockedPost = apiClient.post as jest.Mock;

describe("Forgot Password full-flow E2E integration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePasswordResetStore.getState().resetFlow();
  });

  it("Step 1: validates empty identifier, submits username, and populates store for Step 2", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        detail:
          "If an account exists for that email or username, a 6-digit verification code has been sent.",
      },
    });

    await render(<ForgotPasswordRequestScreen />);
    await fireEvent.press(screen.getByText("Send Reset Code"));
    expect(
      await screen.findByText("Enter your student email or username.")
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("Email or Username"),
      "student_user"
    );
    await fireEvent.press(screen.getByText("Send Reset Code"));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/forgot-password/verify");
    });
    expect(usePasswordResetStore.getState().identifier).toBe("student_user");
  });

  it("Step 2: renders username subtitle, clears server OTP error on edit, shows resend banner, and mints resetToken", async () => {
    usePasswordResetStore.getState().setRequestSubmitted("student_user", 60);

    mockedPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { detail: "Invalid or expired verification code." },
      },
    });
    mockedPost.mockResolvedValueOnce({
      data: { detail: "Resent." },
    });
    mockedPost.mockResolvedValueOnce({
      data: { reset_token: "fresh-reset-token-123" },
    });

    await render(<ForgotPasswordVerifyScreen />);
    expect(screen.getByText(/the email for /)).toBeTruthy();
    expect(screen.getByText(/student_user/)).toBeTruthy();

    const otpInput = screen.getByLabelText("6-digit verification code");
    await fireEvent.changeText(otpInput, "000000");
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );
    expect(
      await screen.findByText("Invalid or expired verification code.")
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("6-digit verification code"),
      "1"
    );
    await waitFor(() => {
      expect(
        screen.queryByText("Invalid or expired verification code.")
      ).toBeNull();
    });

    await act(async () => {
      usePasswordResetStore.setState({ resendAvailableAt: Date.now() - 1000 });
    });
    await fireEvent.press(await screen.findByText("Resend code"));
    expect(
      await screen.findByText("A new 6-digit verification code has been sent.")
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("6-digit verification code"),
      "654321"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Verify Code" })
    );
    await waitFor(() => {
      expect(usePasswordResetStore.getState().resetToken).toBe(
        "fresh-reset-token-123"
      );
      expect(mockPush).toHaveBeenCalledWith("/forgot-password/reset");
    });
  });

  it("Step 3 -> Sign In: preserves token on weak password, updates password, and renders Sign In success banner", async () => {
    usePasswordResetStore.setState({
      identifier: "student_user",
      resetToken: "fresh-reset-token-123",
      resendAvailableAt: Date.now() + 60_000,
      resetSuccessMessage: null,
    });

    mockedPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { new_password: ["This password is too common."] },
      },
    });
    mockedPost.mockResolvedValueOnce({
      data: {
        detail:
          "Your password has been reset. Please sign in with your new password.",
      },
    });

    await render(<ForgotPasswordResetScreen />);
    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "Password123!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "Password123!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(
      await screen.findByText("This password is too common.")
    ).toBeTruthy();
    expect(usePasswordResetStore.getState().resetToken).toBe(
      "fresh-reset-token-123"
    );

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "StrongNewPass987!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "StrongNewPass987!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith("/login");
    });
    expect(usePasswordResetStore.getState().resetToken).toBeNull();
    expect(usePasswordResetStore.getState().identifier).toBeNull();
    expect(usePasswordResetStore.getState().resetSuccessMessage).toBe(
      "Your password has been reset. Please sign in with your new password."
    );
  });

  it("Sign In renders resetSuccessMessage banner after reset completion", async () => {
    usePasswordResetStore
      .getState()
      .completeResetFlow(
        "Your password has been reset. Please sign in with your new password."
      );
    await render(<LoginScreen />);
    expect(
      screen.getByText(
        "Your password has been reset. Please sign in with your new password."
      )
    ).toBeTruthy();
  });

  it("Step 3 Start over escape route resets flow and navigates to /forgot-password", async () => {
    usePasswordResetStore.setState({
      identifier: "student@school.edu",
      resetToken: "expired-token",
      resendAvailableAt: Date.now() + 60_000,
      resetSuccessMessage: null,
    });

    await render(<ForgotPasswordResetScreen />);
    await fireEvent.press(screen.getByText("Start over"));

    expect(mockReplace).toHaveBeenCalledWith("/forgot-password");
    expect(usePasswordResetStore.getState().identifier).toBeNull();
    expect(usePasswordResetStore.getState().resetToken).toBeNull();
  });

  it("Step 1 Sign In link clears passwordResetStore state", async () => {
    usePasswordResetStore.getState().setRequestSubmitted("student@school.edu", 60);
    await render(<ForgotPasswordRequestScreen />);
    await fireEvent.press(screen.getByText("Sign In"));

    expect(mockReplace).toHaveBeenCalledWith("/login");
    expect(usePasswordResetStore.getState().identifier).toBeNull();
  });
});
