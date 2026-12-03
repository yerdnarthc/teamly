import { AppState, type AppStateStatus, Platform } from "react-native";
import { QueryClient, focusManager, onlineManager } from "@tanstack/react-query";
import { isAbortError } from "@/hooks/useCoalescedMutation";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 30,
      retry: (failureCount, error) => {
        if (isAbortError(error)) return false;
        const status = (error as { response?: { status?: number } } | null)
          ?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
    },
  },
});

export function setupQueryLifecycle(): () => void {
  if (Platform.OS === "web") {
    return () => {};
  }

  focusManager.setFocused(AppState.currentState === "active");
  const sub = AppState.addEventListener("change", (status: AppStateStatus) => {
    const isActive = status === "active";
    focusManager.setFocused(isActive);
    if (isActive) {
      onlineManager.setOnline(true);
    }
  });

  return () => {
    sub.remove();
  };
}
