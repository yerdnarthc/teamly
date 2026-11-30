import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react-native";
import ForgotPasswordResetScreen from "../app/forgot-password/reset";
import ForgotPasswordVerifyScreen from "../app/forgot-password/verify";
import LoginScreen from "../app/login";
import { apiClient } from "../src/services/apiClient";
import { useAuthStore } from "../src/stores/authStore";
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
    User: IconStub,
    Lock: IconStub,
    ArrowRight: IconStub,
    CheckCircle2: IconStub,
    AlertCircle: IconStub,
    Eye: IconStub,
    EyeOff: IconStub,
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

describe("Account Recovery Step 3 & Sign In success banner", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePasswordResetStore.setState({
      identifier: "student@school.edu",
      resetToken: "valid-reset-token",
      resendAvailableAt: Date.now() + 60_000,
      resetSuccessMessage: null,
    });
  });

  it("redirects back to /forgot-password if resetToken is missing from memory", async () => {
    usePasswordResetStore.setState({
      identifier: "student@school.edu",
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage: null,
    });

    await render(<ForgotPasswordResetScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/forgot-password");
    });
    expect(screen.queryByText("Step 3 of 3")).toBeNull();
  });

  it("validates short password and mismatched confirmation client-side", async () => {
    await render(<ForgotPasswordResetScreen />);

    expect(screen.getByText("Step 3 of 3")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "short"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "short"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(
      await screen.findByText("Password must be at least 8 characters.")
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "StrongPassword123!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "MismatchPassword123!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(await screen.findByText("Passwords do not match.")).toBeTruthy();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it("surfaces server new_password errors without clearing resetToken and allows retry", async () => {
    mockedPost
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: { new_password: ["This password is too common."] },
        },
      })
      .mockResolvedValueOnce({
        data: {
          detail:
            "Your password has been reset. Please sign in with your new password.",
        },
      });

    await render(<ForgotPasswordResetScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "password123"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "password123"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(
      await screen.findByText("This password is too common.")
    ).toBeTruthy();
    expect(usePasswordResetStore.getState().resetToken).toBe(
      "valid-reset-token"
    );

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "MuchStrongerPass2026!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "MuchStrongerPass2026!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    await waitFor(() => {
      expect(mockedPost).toHaveBeenLastCalledWith(
        "/auth/password-reset/confirm/",
        {
          reset_token: "valid-reset-token",
          new_password: "MuchStrongerPass2026!",
        }
      );
    });

    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith("/login");
    });

    expect(mockReplace).not.toHaveBeenCalledWith("/forgot-password");
    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage:
        "Your password has been reset. Please sign in with your new password.",
    });
  });

  it("shows error banner on expired token (400 detail) and throttling (429)", async () => {
    mockedPost
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: {
            detail: "Reset session expired or invalid. Please request a new code.",
          },
        },
      })
      .mockRejectedValueOnce({
        response: { status: 429, data: { detail: "Throttled" } },
      });

    await render(<ForgotPasswordResetScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "StrongPassword123!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "StrongPassword123!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(
      await screen.findByText(
        "Reset session expired or invalid. Please request a new code."
      )
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    expect(
      await screen.findByText(
        "Too many reset attempts. Please wait a bit and try again."
      )
    ).toBeTruthy();
  });

  it("renders AuthSuccessBanner on Sign In and clears it on dismiss, edit, and login", async () => {
    usePasswordResetStore.setState({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage:
        "Your password has been reset. Please sign in with your new password.",
    });

    await render(<LoginScreen />);

    expect(
      screen.getByText(
        "Your password has been reset. Please sign in with your new password."
      )
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Dismiss success message"));
    expect(
      screen.queryByText(/Your password has been reset/i)
    ).toBeNull();
    expect(usePasswordResetStore.getState().resetSuccessMessage).toBeNull();

    await act(async () => {
      usePasswordResetStore.setState({
        resetSuccessMessage: "Your password has been reset.",
      });
    });
    expect(
      await screen.findByText("Your password has been reset.")
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Username"), "jdoe");
    expect(
      screen.queryByText("Your password has been reset.")
    ).toBeNull();

    const mockLogin = jest.fn().mockResolvedValue(undefined);
    await act(async () => {
      useAuthStore.setState({ login: mockLogin });
      usePasswordResetStore.setState({
        resetSuccessMessage: "Your password has been reset.",
      });
    });
    await fireEvent.changeText(
      screen.getByLabelText("Password"),
      "StrongPassword123!"
    );
    expect(
      screen.queryByText("Your password has been reset.")
    ).toBeNull();

    await act(async () => {
      usePasswordResetStore.setState({
        resetSuccessMessage: "Your password has been reset.",
      });
    });
    await fireEvent.press(screen.getByRole("button", { name: "Sign In" }));
    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalled();
    });
    expect(usePasswordResetStore.getState().resetSuccessMessage).toBeNull();
  });

  it("does not redirect to /forgot-password from mounted Step 2 when Step 3 completes", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        detail:
          "Your password has been reset. Please sign in with your new password.",
      },
    });

    await render(
      <>
        <ForgotPasswordVerifyScreen />
        <ForgotPasswordResetScreen />
      </>
    );

    await fireEvent.changeText(
      screen.getByLabelText("New Password"),
      "StrongerPass2026!"
    );
    await fireEvent.changeText(
      screen.getByLabelText("Confirm Password"),
      "StrongerPass2026!"
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Update Password" })
    );

    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith("/login");
    });

    expect(mockReplace).not.toHaveBeenCalledWith("/forgot-password");
  });
});
