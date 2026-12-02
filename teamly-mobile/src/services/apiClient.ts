import axios, { AxiosError, create, InternalAxiosRequestConfig } from "axios";
import { onlineManager } from "@tanstack/react-query";
import { tokenStorage } from "./tokenStorage";

// Android emulator uses 10.0.2.2, iOS simulator uses localhost, or LAN IP for physical device
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000/api/v1";

export const apiClient = create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 10000,
});

const PUBLIC_AUTH_PATH_RE =
  /(?:^|\/)auth\/(?:token\/(?:(?:refresh|blacklist)\/)?(?:$|\?)|register\/(?:$|\?)|password-reset\/)/;

export function isPublicAuthRequest(url?: string): boolean {
  return Boolean(url && PUBLIC_AUTH_PATH_RE.test(url));
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

// Request interceptor: Attach JWT Bearer Access Token
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    if (!isPublicAuthRequest(config.url)) {
      const token = await tokenStorage.getAccessToken();
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: Transparent token refresh on 401
let isRefreshing = false;
let failedQueue: {
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}[] = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error || !token) {
      prom.reject(error ?? new Error("Missing refreshed access token"));
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

function isAuthRefreshRejection(error: unknown): boolean {
  const status = (error as AxiosError | undefined)?.response?.status;
  if (status === 400 || status === 401 || status === 403) {
    return true;
  }
  return error instanceof Error && error.message === "No refresh token available";
}

apiClient.interceptors.response.use(
  (response) => {
    onlineManager.setOnline(true);
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isPublicAuthRequest(originalRequest.url)
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest._retry = true;
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await tokenStorage.getRefreshToken();
        if (!refreshToken) {
          throw new Error("No refresh token available");
        }

        const response = await axios.post(
          `${API_BASE_URL}/auth/token/refresh/`,
          { refresh: refreshToken },
          { timeout: 10000 }
        );

        const access = response.data?.access;
        const newRefresh = response.data?.refresh;
        if (typeof access !== "string" || !access) {
          throw new Error("Invalid token refresh response");
        }

        await tokenStorage.setAccessToken(access);
        if (newRefresh) {
          await tokenStorage.setRefreshToken(newRefresh);
        }

        processQueue(null, access);
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${access}`;
        }
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        if (isAuthRefreshRejection(refreshError)) {
          await tokenStorage.clearTokens();
          if (unauthorizedHandler) {
            unauthorizedHandler();
          }
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
