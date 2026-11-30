import { apiClient } from "./apiClient";

export interface PasswordResetRequestResponse {
  detail: string;
}

export interface PasswordResetVerifyResponse {
  reset_token: string;
}

export interface PasswordResetConfirmResponse {
  detail: string;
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

export async function confirmPasswordReset(
  resetToken: string,
  newPassword: string
): Promise<PasswordResetConfirmResponse> {
  const response = await apiClient.post<PasswordResetConfirmResponse>(
    "/auth/password-reset/confirm/",
    { reset_token: resetToken, new_password: newPassword }
  );
  return response.data;
}
