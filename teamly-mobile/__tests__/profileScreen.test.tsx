import React from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import ProfileScreen from "../app/(tabs)/profile";
import LoginScreen from "../app/login";
import { AppDialogHost } from "@/components/AppDialogHost";
import { apiClient } from "@/services/apiClient";
import { queryClient as appQueryClient } from "@/services/queryClient";
import { tokenStorage } from "@/services/tokenStorage";
import { useAuthStore } from "@/stores/authStore";
import { useDialogStore } from "@/stores/dialogStore";
import { useLoadingOverlayStore } from "@/stores/loadingOverlayStore";
import { useThemeStore } from "@/stores/themeStore";

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("lucide-react-native", () => ({
  AlertCircle: () => null,
  AlertTriangle: () => null,
  ArrowRight: () => null,
  Bell: () => null,
  BookOpen: () => null,
  CheckCircle2: () => null,
  ChevronRight: () => null,
  Eye: () => null,
  EyeOff: () => null,
  FlaskConical: () => null,
  GraduationCap: () => null,
  Info: () => null,
  Lock: () => null,
  LogOut: () => null,
  Moon: () => null,
  Shield: () => null,
  Smartphone: () => null,
  Sun: () => null,
  User: () => null,
}));

jest.mock("@/components/MicrosoftAccountCard", () => ({
  MicrosoftAccountCard: () => null,
}));

jest.mock("@/components/NotificationCaptureCard", () => ({
  NotificationCaptureCard: () => null,
}));

jest.mock("@/components/TeamlyLogo", () => ({
  TeamlyLogo: () => null,
}));

jest.mock("@/utils/devGuard", () => ({
  isTeamlyDevBuild: () => false,
  isGraphSandboxEnabled: () => false,
}));

jest.mock("@/services/pushNotificationService", () => ({
  deregisterPushTokenAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/services/notificationCaptureService", () => ({
  clearPendingNotificationQueue: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/services/apiClient", () => ({
  registerUnauthorizedHandler: jest.fn(),
  apiClient: {
    get: jest.fn(),
    patch: jest.fn(),
    post: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPatch = apiClient.patch as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

const SAMPLE_PROFILE = {
  username: "arth",
  email: "arth@cit.edu",
  first_name: "Arth",
  middle_name: "",
  last_name: "Andrey",
  bio: "BS Computer Science",
  microsoft_account: {
    is_connected: false,
    teams_user_id: "",
    tenant_id: "",
    connected_at: null,
    needs_reconnect: false,
  },
};

let activeClient: QueryClient | null = null;

function renderProfileWithDialog() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  activeClient = client;
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <View>
          <ProfileScreen />
          <AppDialogHost />
        </View>
      </QueryClientProvider>
    ),
  };
}

describe("LoginScreen BrandLoadingOverlay", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useLoadingOverlayStore.setState({
      visible: false,
      reason: null,
      isReady: false,
      triggerId: 0,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("does not show sign-in BrandLoadingOverlay while validating or when login fails, and marks sign-out ready on mount", async () => {
    const showSpy = jest.spyOn(useLoadingOverlayStore.getState(), "show");
    const markReadySpy = jest.spyOn(
      useLoadingOverlayStore.getState(),
      "markReady"
    );
    const loginSpy = jest
      .spyOn(useAuthStore.getState(), "login")
      .mockRejectedValueOnce(new Error("Invalid credentials"));

    await render(<LoginScreen />);
    expect(markReadySpy).toHaveBeenCalledWith("sign-out");

    await act(async () => {
      fireEvent.changeText(
        screen.getByPlaceholderText("Enter username"),
        "arth"
      );
      fireEvent.changeText(
        screen.getByPlaceholderText("Enter password"),
        "badpass"
      );
    });
    await act(async () => {
      fireEvent.press(screen.getAllByText("Sign In")[1]);
    });

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith("arth", "badpass");
      expect(showSpy).not.toHaveBeenCalled();
    });

    showSpy.mockRestore();
    markReadySpy.mockRestore();
    loginSpy.mockRestore();
  });

  it("shows sign-in BrandLoadingOverlay only after login succeeds before routing", async () => {
    const events: string[] = [];
    const showSpy = jest
      .spyOn(useLoadingOverlayStore.getState(), "show")
      .mockImplementation((reason) => {
        events.push(`show:${reason}`);
      });
    const loginSpy = jest
      .spyOn(useAuthStore.getState(), "login")
      .mockImplementationOnce(async () => {
        events.push("login:resolved");
      });
    mockReplace.mockImplementationOnce((path: string) => {
      events.push(`replace:${path}`);
    });

    await render(<LoginScreen />);

    await act(async () => {
      fireEvent.changeText(
        screen.getByPlaceholderText("Enter username"),
        "arth"
      );
      fireEvent.changeText(
        screen.getByPlaceholderText("Enter password"),
        "goodpass"
      );
    });
    await act(async () => {
      fireEvent.press(screen.getAllByText("Sign In")[1]);
    });

    await waitFor(() => {
      expect(events).toEqual([
        "login:resolved",
        "show:sign-in",
        "replace:/(tabs)",
      ]);
    });

    showSpy.mockRestore();
    loginSpy.mockRestore();
  });
});

describe("ProfileScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().reset();
    useDialogStore.setState({ visible: false });
    useLoadingOverlayStore.setState({
      visible: false,
      reason: null,
      isReady: false,
      triggerId: 0,
    });
    useAuthStore.setState({
      isAuthenticated: true,
      isLoading: false,
      user: {
        id: 1,
        username: "arth",
        email: "arth@cit.edu",
      },
    });
    mockedGet.mockImplementation((url: string) => {
      if (url === "/profile/") {
        return Promise.resolve({ data: SAMPLE_PROFILE });
      }
      if (url === "/notifications/preferences/") {
        return Promise.resolve({
          data: {
            deadline_enabled: true,
            lead_hours: 24,
            new_assignment: true,
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  afterEach(() => {
    cleanup();
    activeClient?.clear();
    activeClient = null;
  });

  it("loads profile data, validates inline, saves updates, and shows inline error banner on failure", async () => {
    mockedPatch.mockResolvedValueOnce({
      data: { ...SAMPLE_PROFILE, first_name: "Andrey", bio: "Senior Year" },
    });

    await renderProfileWithDialog();

    await waitFor(() => {
      expect(screen.getByText("Arth Andrey")).toBeTruthy();
      expect(screen.getByText("arth@cit.edu")).toBeTruthy();
      expect(screen.getByText("Deadline Reminders")).toBeTruthy();
      expect(screen.getByText("24h")).toBeTruthy();
    });

    // Empty first name triggers inline validation without hitting API
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("profile-first-name-input"), "   ");
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("profile-save-button"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("profile-first-name-error")).toHaveTextContent(
        "Enter your first name."
      );
    });
    expect(mockedPatch).not.toHaveBeenCalled();

    // Over-length bio triggers inline validation
    await act(async () => {
      fireEvent.changeText(
        screen.getByTestId("profile-first-name-input"),
        "Arth"
      );
      fireEvent.changeText(
        screen.getByTestId("profile-bio-input"),
        "x".repeat(501)
      );
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("profile-save-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("profile-bio-error")).toHaveTextContent(
        "Academic bio must be 500 characters or fewer."
      );
    });
    expect(mockedPatch).not.toHaveBeenCalled();

    // Valid edit saves and shows success banner
    await act(async () => {
      fireEvent.changeText(
        screen.getByTestId("profile-first-name-input"),
        "Andrey"
      );
      fireEvent.changeText(
        screen.getByTestId("profile-bio-input"),
        "Senior Year"
      );
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("profile-save-button"));
    });

    await waitFor(() => {
      expect(mockedPatch).toHaveBeenCalledWith("/profile/", {
        first_name: "Andrey",
        last_name: "Andrey",
        bio: "Senior Year",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("profile-success-banner")).toBeTruthy();
    });

    // Server failure shows non-intrusive inline error banner
    mockedPatch.mockRejectedValueOnce(new Error("500"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("profile-save-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("profile-error-banner")).toBeTruthy();
    });
  });

  it("confirms Log Out via Soft Minimalist dialog, shows BrandLoadingOverlay, blacklists token, wipes cache, and routes to /login", async () => {
    const events: string[] = [];
    const clearCacheSpy = jest
      .spyOn(appQueryClient, "clear")
      .mockImplementation(() => {
        events.push("clearCache");
      });
    const showOverlaySpy = jest
      .spyOn(useLoadingOverlayStore.getState(), "show")
      .mockImplementation((reason) => {
        events.push(`show:${reason}`);
      });
    jest.spyOn(tokenStorage, "getRefreshToken").mockResolvedValue("ref-tok-1");
    jest.spyOn(tokenStorage, "clearTokens").mockResolvedValue(undefined);
    mockedPost.mockImplementationOnce(async () => {
      events.push("blacklist");
      return { data: {} };
    });
    mockReplace.mockImplementationOnce((path: string) => {
      events.push(`replace:${path}`);
    });

    await renderProfileWithDialog();

    await waitFor(() => {
      expect(screen.getByTestId("profile-logout-button")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId("profile-logout-button"));
    });

    expect(screen.getByTestId("app-dialog-title")).toHaveTextContent("Log Out");

    await act(async () => {
      fireEvent.press(screen.getByTestId("app-dialog-btn-1"));
    });

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith(
        "/auth/token/blacklist/",
        { refresh: "ref-tok-1" },
        { timeout: 3000 }
      );
      expect(events).toEqual([
        "blacklist",
        "clearCache",
        "show:sign-out",
        "replace:/login",
      ]);
    });

    clearCacheSpy.mockRestore();
    showOverlaySpy.mockRestore();
  });

  it("switches 3-way Theme Mode optimistically, persists LIGHT, and rolls back DARK on server error", async () => {
    jest.useFakeTimers();
    try {
      mockedPatch.mockResolvedValueOnce({ data: { theme: "LIGHT" } });
      mockedPatch.mockRejectedValueOnce(new Error("Network error"));

      await renderProfileWithDialog();

      await waitFor(() => {
        expect(screen.getByTestId("profile-theme-LIGHT")).toBeTruthy();
      });

      await act(async () => {
        fireEvent.press(screen.getByTestId("profile-theme-LIGHT"));
      });
      expect(useThemeStore.getState().theme).toBe("LIGHT");

      await act(async () => {
        jest.advanceTimersByTime(350);
      });
      await waitFor(() => {
        expect(mockedPatch).toHaveBeenCalledWith(
          "/auth/preferences/",
          { theme: "LIGHT" },
          expect.objectContaining({ signal: expect.any(Object) })
        );
      });
      expect(useThemeStore.getState().theme).toBe("LIGHT");

      await act(async () => {
        fireEvent.press(screen.getByTestId("profile-theme-DARK"));
      });
      expect(useThemeStore.getState().theme).toBe("DARK");

      await act(async () => {
        jest.advanceTimersByTime(350);
      });

      await waitFor(() => {
        expect(useThemeStore.getState().theme).toBe("LIGHT");
      });
    } finally {
      cleanup();
      activeClient?.clear();
      activeClient = null;
      jest.useRealTimers();
    }
  });
});
