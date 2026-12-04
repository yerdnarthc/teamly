import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import * as dialogStore from "../src/stores/dialogStore";
import { MicrosoftAccountCard } from "../src/components/MicrosoftAccountCard";
import {
  connectMicrosoftAccount,
  disconnectMicrosoftAccount,
} from "../src/services/microsoftAuthService";

jest.mock("lucide-react-native", () => ({
  AlertTriangle: () => null,
  ChevronRight: () => null,
  Link2: () => null,
  Share2: () => null,
  Unlink: () => null,
}));

jest.mock("../src/services/microsoftAuthService", () => {
  const actual = jest.requireActual("../src/services/microsoftAuthService");
  return {
    ...actual,
    connectMicrosoftAccount: jest.fn(),
    disconnectMicrosoftAccount: jest.fn(),
  };
});

const mockedConnect = connectMicrosoftAccount as jest.Mock;
const mockedDisconnect = disconnectMicrosoftAccount as jest.Mock;

describe("MicrosoftAccountCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders disconnected state and triggers Connect Microsoft Account", async () => {
    mockedConnect.mockResolvedValueOnce({
      status: "connected",
      microsoftAccount: {
        is_connected: true,
        teams_user_id: "u-1",
        tenant_id: "cit-tenant-1",
        connected_at: "2026-12-01T10:00:00Z",
        needs_reconnect: false,
      },
    });
    const onStatusChanged = jest.fn();
    const onOpenDiagnostics = jest.fn();

    const { getByTestId, getByText } = await render(
      <MicrosoftAccountCard
        account={{
          is_connected: false,
          teams_user_id: "",
          tenant_id: "",
          connected_at: null,
          needs_reconnect: false,
        }}
        isDark={false}
        onStatusChanged={onStatusChanged}
        onOpenDiagnostics={onOpenDiagnostics}
      />
    );

    expect(getByText("NOT CONNECTED")).toBeTruthy();
    fireEvent.press(getByTestId("microsoft-connect-button"));

    await waitFor(() => {
      expect(mockedConnect).toHaveBeenCalledTimes(1);
      expect(onStatusChanged).toHaveBeenCalledTimes(1);
    });

    fireEvent.press(getByTestId("microsoft-diagnostics-link"));
    expect(onOpenDiagnostics).toHaveBeenCalledTimes(1);
  });

  it("renders inline recovery banner when Entra consent_required fails connect", async () => {
    mockedConnect.mockRejectedValueOnce(
      new Error(
        "Your school's Microsoft 365 IT admin needs to approve Teamly for Education permissions before Institutional Sync can connect."
      )
    );

    const { getByTestId, getByText } = await render(
      <MicrosoftAccountCard
        account={{
          is_connected: false,
          teams_user_id: "",
          tenant_id: "",
          connected_at: null,
          needs_reconnect: false,
        }}
        isDark={false}
        onStatusChanged={jest.fn()}
        onOpenDiagnostics={jest.fn()}
      />
    );

    fireEvent.press(getByTestId("microsoft-connect-button"));

    await waitFor(() => {
      expect(getByTestId("microsoft-oauth-error-banner")).toBeTruthy();
      expect(getByText(/IT admin needs to approve/i)).toBeTruthy();
    });
  });

  it("auto-dismisses the OAuth error banner after 5 seconds", async () => {
    jest.useFakeTimers();
    try {
      mockedConnect.mockRejectedValueOnce(
        new Error("Microsoft OAuth is not configured on this server yet.")
      );

      const { getByTestId, queryByTestId } = await render(
        <MicrosoftAccountCard
          account={{
            is_connected: false,
            teams_user_id: "",
            tenant_id: "",
            connected_at: null,
            needs_reconnect: false,
          }}
          isDark={false}
          onStatusChanged={jest.fn()}
          onOpenDiagnostics={jest.fn()}
        />
      );

      await act(async () => {
        fireEvent.press(getByTestId("microsoft-connect-button"));
      });

      expect(getByTestId("microsoft-oauth-error-banner")).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      expect(queryByTestId("microsoft-oauth-error-banner")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("renders connected state with tenant metadata and confirms Disconnect", async () => {
    mockedDisconnect.mockResolvedValueOnce({ disconnected: true });
    const alertSpy = jest
      .spyOn(dialogStore, "showAlertDialog")
      .mockImplementation((_t, _m, buttons) => {
        const disconnectBtn = buttons?.find((b) => b.text === "Disconnect");
        disconnectBtn?.onPress?.();
      });
    const onStatusChanged = jest.fn();

    const { getByTestId, getByText } = await render(
      <MicrosoftAccountCard
        account={{
          is_connected: true,
          teams_user_id: "u-1",
          tenant_id: "cit-tenant-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: false,
        }}
        isDark={true}
        onStatusChanged={onStatusChanged}
        onOpenDiagnostics={jest.fn()}
      />
    );

    expect(getByText("CONNECTED")).toBeTruthy();
    expect(getByText("cit-tenant-1")).toBeTruthy();

    fireEvent.press(getByTestId("microsoft-disconnect-button"));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(mockedDisconnect).toHaveBeenCalledTimes(1);
      expect(onStatusChanged).toHaveBeenCalledTimes(1);
    });

    alertSpy.mockRestore();
  });

  it("renders Reconnect prompt and CTA when needs_reconnect is true", async () => {
    const { getByText } = await render(
      <MicrosoftAccountCard
        account={{
          is_connected: true,
          teams_user_id: "u-1",
          tenant_id: "cit-tenant-1",
          connected_at: "2026-12-01T10:00:00Z",
          needs_reconnect: true,
        }}
        isDark={false}
        onStatusChanged={jest.fn()}
        onOpenDiagnostics={jest.fn()}
      />
    );

    expect(getByText("RECONNECT")).toBeTruthy();
    expect(getByText("Reconnect Microsoft Account")).toBeTruthy();
  });
});
