import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { apiClient, isPublicAuthRequest } from "../apiClient";
import { tokenStorage } from "../tokenStorage";

jest.mock("../tokenStorage", () => ({
  tokenStorage: {
    getAccessToken: jest.fn(),
    getRefreshToken: jest.fn(),
    setAccessToken: jest.fn(),
    setRefreshToken: jest.fn(),
    clearTokens: jest.fn(),
  },
}));

describe("isPublicAuthRequest", () => {
  it("matches public auth endpoints", () => {
    expect(isPublicAuthRequest("/auth/token/")).toBe(true);
    expect(isPublicAuthRequest("/auth/token/refresh/")).toBe(true);
    expect(isPublicAuthRequest("/auth/register/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/request/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/verify/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/confirm/")).toBe(true);
  });

  it("does not match protected endpoints", () => {
    expect(isPublicAuthRequest("/assignments/")).toBe(false);
    expect(isPublicAuthRequest("/auth/preferences/")).toBe(false);
    expect(isPublicAuthRequest("/auth/token/blacklist/")).toBe(false);
    expect(isPublicAuthRequest(undefined)).toBe(false);
  });
});

describe("apiClient auth 401 handling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("passes 401 on /auth/token/ straight through without triggering token refresh", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    const config: InternalAxiosRequestConfig = {
      url: "/auth/token/",
      method: "post",
      headers: new AxiosHeaders(),
    };
    const unauthorizedError = new AxiosError(
      "Request failed with status code 401",
      "ERR_BAD_REQUEST",
      config,
      {},
      {
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        config,
        data: { detail: "No active account found with the given credentials" },
      }
    );

    apiClient.defaults.adapter = jest
      .fn()
      .mockRejectedValueOnce(unauthorizedError);

    try {
      await expect(
        apiClient.post("/auth/token/", { username: "u", password: "wrong" })
      ).rejects.toMatchObject({
        response: {
          status: 401,
          data: {
            detail: "No active account found with the given credentials",
          },
        },
      });
      expect(tokenStorage.getAccessToken).not.toHaveBeenCalled();
      expect(tokenStorage.getRefreshToken).not.toHaveBeenCalled();
      expect(tokenStorage.clearTokens).not.toHaveBeenCalled();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
