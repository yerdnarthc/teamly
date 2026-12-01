import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { apiClient } from "./apiClient";

WebBrowser.maybeCompleteAuthSession();

export interface MicrosoftAccountStatus {
  is_connected: boolean;
  teams_user_id: string;
  tenant_id: string;
  connected_at: string | null;
  needs_reconnect: boolean;
}

export type MicrosoftConnectResult =
  | { status: "connected"; microsoftAccount: MicrosoftAccountStatus }
  | { status: "cancelled" };

export function getMicrosoftRedirectUri(): string {
  return AuthSession.makeRedirectUri({
    path: "auth/microsoft",
  });
}

export function mapMicrosoftOAuthError(
  errorCode?: string | null,
  fallbackMessage?: string | null
): string {
  const normalized = (errorCode || "").trim().toLowerCase();
  switch (normalized) {
    case "consent_required":
    case "admin_consent_required":
      return "Your school's Microsoft 365 IT admin needs to approve Teamly for Education permissions before Institutional Sync can connect.";
    case "access_denied":
      return "Microsoft sign-in was denied or requires school admin approval. You can try again or use Student Direct Mode once available.";
    case "interaction_required":
      return "Microsoft requires an interactive sign-in step (such as MFA or re-consent). Please tap Reconnect to sign in again.";
    case "state_mismatch":
    case "invalid_state":
      return "Sign-in session expired or did not match. Please try connecting again.";
    case "account_already_linked":
      return "This Microsoft school account is already linked to another Teamly account.";
    case "oauth_not_configured":
      return "Microsoft OAuth is not configured on this server yet.";
    default:
      return (
        (fallbackMessage || "").trim() ||
        "Could not complete Microsoft sign-in. Please try again."
      );
  }
}

function parseCallbackParams(callbackUrl: string): URLSearchParams {
  const queryIndex = callbackUrl.indexOf("?");
  if (queryIndex === -1) {
    return new URLSearchParams();
  }
  const hashIndex = callbackUrl.indexOf("#", queryIndex);
  const query =
    hashIndex === -1
      ? callbackUrl.slice(queryIndex + 1)
      : callbackUrl.slice(queryIndex + 1, hashIndex);
  return new URLSearchParams(query);
}

export async function connectMicrosoftAccount(): Promise<MicrosoftConnectResult> {
  const redirectUri = getMicrosoftRedirectUri();
  const authRes = await apiClient.post<{
    auth_url: string;
    state: string;
    redirect_uri: string;
  }>("/sync/microsoft/auth-url/", { redirect_uri: redirectUri });

  const { auth_url: authUrl, state, redirect_uri: effectiveRedirect } = authRes.data;
  const sessionResult = await WebBrowser.openAuthSessionAsync(
    authUrl,
    effectiveRedirect
  );

  if (sessionResult.type === "cancel" || sessionResult.type === "dismiss") {
    return { status: "cancelled" };
  }

  if (sessionResult.type !== "success" || !sessionResult.url) {
    throw new Error(mapMicrosoftOAuthError("auth_failed"));
  }

  const params = parseCallbackParams(sessionResult.url);
  const errorCode = params.get("error");
  if (errorCode) {
    throw new Error(
      mapMicrosoftOAuthError(errorCode, params.get("error_description"))
    );
  }

  const code = params.get("code");
  const returnedState = params.get("state");
  if (!returnedState || returnedState !== state) {
    throw new Error(mapMicrosoftOAuthError("state_mismatch"));
  }
  if (!code) {
    throw new Error(mapMicrosoftOAuthError("missing_code"));
  }

  const callbackRes = await apiClient.post<{
    microsoft_account: MicrosoftAccountStatus;
  }>("/sync/microsoft/callback/", {
    code,
    state: returnedState,
    redirect_uri: effectiveRedirect,
  });

  return {
    status: "connected",
    microsoftAccount: callbackRes.data.microsoft_account,
  };
}

export async function disconnectMicrosoftAccount(): Promise<{
  disconnected: boolean;
  microsoft_account: MicrosoftAccountStatus;
}> {
  const res = await apiClient.post<{
    disconnected: boolean;
    microsoft_account: MicrosoftAccountStatus;
  }>("/sync/microsoft/disconnect/");
  return res.data;
}
