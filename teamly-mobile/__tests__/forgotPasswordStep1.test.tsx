import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import LoginScreen from "../app/login";
import ForgotPasswordRequestScreen from "../app/forgot-password/index";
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
    User: IconStub,
    Lock: IconStub,
    ArrowRight: IconStub,
    Mail: IconStub,
    CheckCircle2: IconStub,
    AlertCircle: IconStub,
    Eye: IconStub,
    EyeOff: IconStub,
  };
});

jest.mock("../src/services/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
  },
  registerUnauthorizedHandler: jest.fn(),
}));

const mockedPost = apiClient.post as jest.Mock;

describe("Account Recovery Step 1 & Sign In navigation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePasswordResetStore.setState({
      identifier: null,
      resendAvailableAt: null,
    });
  });

  it("navigates from Sign In Forgot password? to /forgot-password without web-portal notice", async () => {
    await render(<LoginScreen />);

    expect(
      screen.queryByText(/Password reset is currently handled/i)
    ).toBeNull();

    await fireEvent.press(screen.getByText("Forgot password?"));

    expect(mockPush).toHaveBeenCalledWith("/forgot-password");
  });

  it("shows inline validation error when submitting blank identifier", async () => {
    await render(<ForgotPasswordRequestScreen />);

    expect(screen.getByText("Step 1 of 3")).toBeTruthy();

    await fireEvent.press(screen.getByText("Send Reset Code"));

    expect(
      await screen.findByText("Enter your student email or username.")
    ).toBeTruthy();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it("submits trimmed identifier, updates store, and renders confirmation state", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        detail:
          "If an account exists for that email or username, a 6-digit verification code has been sent.",
      },
    });

    await render(<ForgotPasswordRequestScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("Email or Username"),
      "  Student@School.edu  "
    );
    await fireEvent.press(screen.getByText("Send Reset Code"));

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith("/auth/password-reset/request/", {
        identifier: "Student@School.edu",
      });
    });

    expect(await screen.findByText("Check your email")).toBeTruthy();
    expect(
      screen.getByText(/If an account exists for that email or username/i)
    ).toBeTruthy();

    const state = usePasswordResetStore.getState();
    expect(state.identifier).toBe("Student@School.edu");
    expect(state.resendAvailableAt).toEqual(expect.any(Number));
  });

  it("shows error banner on 429 rate limit or network error", async () => {
    mockedPost.mockRejectedValueOnce({
      response: { status: 429, data: { detail: "Throttled" } },
    });

    await render(<ForgotPasswordRequestScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("Email or Username"),
      "student@school.edu"
    );
    await fireEvent.press(screen.getByText("Send Reset Code"));

    expect(
      await screen.findByText(
        "Too many reset attempts. Please wait a bit and try again."
      )
    ).toBeTruthy();

    mockedPost.mockRejectedValueOnce(new Error("Network Error"));
    await fireEvent.press(screen.getByText("Send Reset Code"));

    expect(
      await screen.findByText(
        "Unable to reach the server. Check your connection and try again."
      )
    ).toBeTruthy();
  });
});
