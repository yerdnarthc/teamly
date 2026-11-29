import { apiClient } from "./apiClient";

export interface PasswordResetRequestResponse {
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
