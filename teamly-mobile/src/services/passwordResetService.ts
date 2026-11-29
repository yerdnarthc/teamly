import { apiClient } from "./apiClient";

export interface PasswordResetRequestResponse {
  detail: string;
}

export interface PasswordResetVerifyResponse {
  reset_token: string;
}

export async function requestPasswordReset(
  identifier: string
): Promise<PasswordResetRequestResponse> {
  const response = await apiClient.post<PasswordResetRequestResponse>(
    "/auth/password-reset/request/",
    { identifier }
  );
  return response.data;
}

export async function verifyPasswordResetCode(
  identifier: string,
  code: string
): Promise<PasswordResetVerifyResponse> {
  const response = await apiClient.post<PasswordResetVerifyResponse>(
    "/auth/password-reset/verify/",
    { identifier, code }
  );
  return response.data;
}
