import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL, apiClient, isPublicAuthRequest } from "../apiClient";
import { queryClient } from "../queryClient";
import { tokenStorage } from "../tokenStorage";
import { useAuthStore } from "../../stores/authStore";

function makeUnauthorizedError(url: string, detail: string) {
  const config: InternalAxiosRequestConfig = {
    url,
    method: "post",
    headers: new AxiosHeaders(),
  };
  return new AxiosError(
    "Request failed with status code 401",
    "ERR_BAD_REQUEST",
    config,
    {},
    {
      status: 401,
      statusText: "Unauthorized",
      headers: {},
      config,
      data: { detail },
    }
  );
}

function seedSession() {
  queryClient.setQueryData(["assignments"], [{ id: 1 }]);
  useAuthStore.setState({
    user: { id: 1, username: "alice", email: "alice@teamly.edu" },
    isAuthenticated: true,
  });
}

function expectSessionCleared() {
  expect(tokenStorage.clearTokens).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryData(["assignments"])).toBeUndefined();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(useAuthStore.getState().user).toBeNull();
}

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
    expect(isPublicAuthRequest("/auth/token/blacklist/")).toBe(true);
    expect(isPublicAuthRequest("/auth/register/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/request/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/verify/")).toBe(true);
    expect(isPublicAuthRequest("/auth/password-reset/confirm/")).toBe(true);
  });

  it("does not match protected endpoints", () => {
    expect(isPublicAuthRequest("/assignments/")).toBe(false);
    expect(isPublicAuthRequest("/auth/preferences/")).toBe(false);
    expect(isPublicAuthRequest(undefined)).toBe(false);
  });
});

describe("apiClient auth 401 handling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    queryClient.clear();
  });

  it("passes 401 on /auth/token/ straight through without triggering token refresh", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnauthorizedError(
          "/auth/token/",
          "No active account found with the given credentials"
        )
      );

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

  it("expired-token logout sends one blacklist request without Authorization header and skips refresh", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    const refreshSpy = jest.spyOn(axios, "post").mockResolvedValue({ data: {} });
    (tokenStorage.getAccessToken as jest.Mock).mockResolvedValue("expired-access");
    (tokenStorage.getRefreshToken as jest.Mock).mockResolvedValue("valid-refresh");
    seedSession();

    const adapterSpy = jest.fn(async (config: InternalAxiosRequestConfig) => ({
      status: 200,
      statusText: "OK",
      headers: {},
      config,
      data: {},
    }));
    apiClient.defaults.adapter = adapterSpy;

    try {
      await useAuthStore.getState().logout();

      expect(adapterSpy).toHaveBeenCalledTimes(1);
      const sentConfig = adapterSpy.mock.calls[0][0];
      expect(sentConfig.url).toBe("/auth/token/blacklist/");
      expect(sentConfig.headers?.Authorization).toBeUndefined();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(tokenStorage.getAccessToken).not.toHaveBeenCalled();
      expectSessionCleared();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      refreshSpy.mockRestore();
    }
  });

  it("forced 401 refresh failure clears query cache, clears tokens, and resets auth state", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    seedSession();
    (tokenStorage.getAccessToken as jest.Mock).mockResolvedValue("expired-access");
    (tokenStorage.getRefreshToken as jest.Mock).mockResolvedValue("revoked-refresh");

    apiClient.defaults.adapter = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnauthorizedError("/assignments/", "Token is invalid or expired")
      );
    const refreshSpy = jest
      .spyOn(axios, "post")
      .mockRejectedValueOnce(
        makeUnauthorizedError("/auth/token/refresh/", "Token is blacklisted")
      );

    try {
      await expect(apiClient.get("/assignments/")).rejects.toThrow();

      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith(
        `${API_BASE_URL}/auth/token/refresh/`,
        { refresh: "revoked-refresh" },
        { timeout: 10000 }
      );
      expectSessionCleared();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      refreshSpy.mockRestore();
    }
  });

  it("queues concurrent 401 requests behind a single refresh and sets _retry", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    seedSession();
    let currentAccess = "expired-access";
    (tokenStorage.getAccessToken as jest.Mock).mockImplementation(async () => currentAccess);
    (tokenStorage.setAccessToken as jest.Mock).mockImplementation(async (t: string) => {
      currentAccess = t;
    });
    (tokenStorage.getRefreshToken as jest.Mock).mockResolvedValue("valid-refresh");

    const refreshSpy = jest.spyOn(axios, "post").mockResolvedValue({
      data: { access: "fresh-access" },
    });

    const adapterSpy = jest.fn(async (config: InternalAxiosRequestConfig) => {
      if (config.headers?.Authorization === "Bearer fresh-access") {
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: { ok: true },
        };
      }
      throw makeUnauthorizedError(config.url || "/assignments/", "Expired");
    });
    apiClient.defaults.adapter = adapterSpy;

    try {
      const [r1, r2] = await Promise.all([
        apiClient.get("/assignments/"),
        apiClient.get("/profile/"),
      ]);
      expect(r1.data).toEqual({ ok: true });
      expect(r2.data).toEqual({ ok: true });
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(tokenStorage.setAccessToken).toHaveBeenCalledWith("fresh-access");
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      refreshSpy.mockRestore();
    }
  });

  it("does not wipe session on transient network error during token refresh", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    seedSession();
    (tokenStorage.getAccessToken as jest.Mock).mockResolvedValue("expired-access");
    (tokenStorage.getRefreshToken as jest.Mock).mockResolvedValue("valid-refresh");

    apiClient.defaults.adapter = jest
      .fn()
      .mockRejectedValueOnce(makeUnauthorizedError("/assignments/", "Expired"));
    const refreshSpy = jest
      .spyOn(axios, "post")
      .mockRejectedValueOnce(new Error("Network Error"));

    try {
      await expect(apiClient.get("/assignments/")).rejects.toThrow("Network Error");
      expect(tokenStorage.clearTokens).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
      refreshSpy.mockRestore();
    }
  });
});
