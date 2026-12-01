import { create } from "zustand";

export type LoadingOverlayReason = "launch" | "resume" | "sign-in" | "sign-out";

const DURATION_CONFIG: Record<
  LoadingOverlayReason,
  { minDurationMs: number; maxDurationMs: number }
> = {
  launch: { minDurationMs: 750, maxDurationMs: 2200 },
  resume: { minDurationMs: 650, maxDurationMs: 650 },
  "sign-in": { minDurationMs: 750, maxDurationMs: 1600 },
  "sign-out": { minDurationMs: 650, maxDurationMs: 1400 },
};

interface LoadingOverlayState {
  visible: boolean;
  reason: LoadingOverlayReason | null;
  isReady: boolean;
  shownAt: number;
  minDurationMs: number;
  maxDurationMs: number;
  triggerId: number;
  show: (reason: LoadingOverlayReason) => void;
  markReady: (reason: LoadingOverlayReason) => void;
  hide: () => void;
}

export const useLoadingOverlayStore = create<LoadingOverlayState>((set) => ({
  visible: true,
  reason: "launch",
  isReady: false,
  shownAt: Date.now(),
  minDurationMs: DURATION_CONFIG.launch.minDurationMs,
  maxDurationMs: DURATION_CONFIG.launch.maxDurationMs,
  triggerId: 0,

  show: (reason) => {
    const { minDurationMs, maxDurationMs } = DURATION_CONFIG[reason];
    set((state) => ({
      visible: true,
      reason,
      isReady: reason === "resume",
      shownAt: Date.now(),
      minDurationMs,
      maxDurationMs,
      triggerId: state.triggerId + 1,
    }));
  },

  markReady: (reason) => {
    set((state) => {
      if (!state.visible || state.reason !== reason || state.isReady) {
        return state;
      }
      return { isReady: true };
    });
  },

  hide: () => {
    set({
      visible: false,
      reason: null,
      isReady: false,
    });
  },
}));
