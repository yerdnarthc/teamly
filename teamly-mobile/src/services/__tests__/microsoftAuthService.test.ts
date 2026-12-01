import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { apiClient } from "../apiClient";
import {
  connectMicrosoftAccount,
  disconnectMicrosoftAccount,
  mapMicrosoftOAuthError,
} from "../microsoftAuthService";

jest.mock("expo-auth-session", () => ({
  makeRedirectUri: jest.fn(() => "teamly-dev://auth/microsoft"),
}));

jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

jest.mock("../apiClient", () => ({
  apiClient: {
    post: jest.fn(),
  },
}));

const mockedPost = apiClient.post as jest.Mock;
const mockedOpenAuth = WebBrowser.openAuthSessionAsync as jest.Mock;

describe("microsoftAuthService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("completes OAuth2 PKCE connect flow and returns connected account", async () => {
    mockedPost
      .mockResolvedValueOnce({
        data: {
          auth_url: "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?state=st-1",
          state: "st-1",
          redirect_uri: "teamly-dev://auth/microsoft",
        },
      })
      .mockResolvedValueOnce({
        data: {
          microsoft_account: {
            is_connected: true,
            teams_user_id: "ms-user-1",
            tenant_id: "cit-tenant-1",
            connected_at: "2026-12-01T10:00:00Z",
            needs_reconnect: false,
          },
        },
      });

    mockedOpenAuth.mockResolvedValueOnce({
      type: "success",
      url: "teamly-dev://auth/microsoft?code=code-abc&state=st-1",
    });

    const result = await connectMicrosoftAccount();
    expect(AuthSession.makeRedirectUri).toHaveBeenCalledWith({
      path: "auth/microsoft",
    });
    expect(result).toEqual({
      status: "connected",
      microsoftAccount: {
        is_connected: true,
        teams_user_id: "ms-user-1",
        tenant_id: "cit-tenant-1",
        connected_at: "2026-12-01T10:00:00Z",
        needs_reconnect: false,
      },
    });
    expect(mockedPost).toHaveBeenNthCalledWith(2, "/sync/microsoft/callback/", {
      code: "code-abc",
      state: "st-1",
      redirect_uri: "teamly-dev://auth/microsoft",
    });
  });

  it("returns cancelled when student dismisses the browser session", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        auth_url: "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?state=st-2",
        state: "st-2",
        redirect_uri: "teamly-dev://auth/microsoft",
      },
    });
    mockedOpenAuth.mockResolvedValueOnce({ type: "cancel" });

    const result = await connectMicrosoftAccount();
    expect(result).toEqual({ status: "cancelled" });
    expect(mockedPost).toHaveBeenCalledTimes(1);
  });

  it("maps Entra consent_required error to school IT admin approval copy", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        auth_url: "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?state=st-3",
        state: "st-3",
        redirect_uri: "teamly-dev://auth/microsoft",
      },
    });
    mockedOpenAuth.mockResolvedValueOnce({
      type: "success",
      url: "teamly-dev://auth/microsoft?error=consent_required&error_description=Need+admin+approval",
    });

    await expect(connectMicrosoftAccount()).rejects.toThrow(
      /IT admin needs to approve/i
    );
  });

  it("rejects mismatched OAuth state before calling backend callback", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        auth_url: "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?state=expected",
        state: "expected",
        redirect_uri: "teamly-dev://auth/microsoft",
      },
    });
    mockedOpenAuth.mockResolvedValueOnce({
      type: "success",
      url: "teamly-dev://auth/microsoft?code=abc&state=tampered",
    });

    await expect(connectMicrosoftAccount()).rejects.toThrow(/expired or did not match/i);
    expect(mockedPost).toHaveBeenCalledTimes(1);
  });

  it("calls disconnect endpoint", async () => {
    mockedPost.mockResolvedValueOnce({
      data: {
        disconnected: true,
        microsoft_account: {
          is_connected: false,
          teams_user_id: "",
          tenant_id: "",
          connected_at: null,
          needs_reconnect: false,
        },
      },
    });

    const res = await disconnectMicrosoftAccount();
    expect(res.disconnected).toBe(true);
    expect(mockedPost).toHaveBeenCalledWith("/sync/microsoft/disconnect/");
  });

  it("maps access_denied cleanly", () => {
    expect(mapMicrosoftOAuthError("access_denied")).toMatch(/denied|admin approval/i);
  });
});
