import { create } from "zustand";

interface PasswordResetState {
  identifier: string | null;
  resetToken: string | null;
  resendAvailableAt: number | null;
  resetSuccessMessage: string | null;
  setRequestSubmitted: (identifier: string, cooldownSeconds?: number) => void;
  setResetToken: (resetToken: string) => void;
  completeResetFlow: (message?: string) => void;
  clearResetSuccessMessage: () => void;
  resetFlow: () => void;
}

const CLEARED_FLOW_STATE = {
  identifier: null,
  resetToken: null,
  resendAvailableAt: null,
} as const;

export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  ...CLEARED_FLOW_STATE,
  resetSuccessMessage: null,

  setRequestSubmitted: (identifier, cooldownSeconds = 60) =>
    set({
      identifier,
      resetToken: null,
      resendAvailableAt: Date.now() + cooldownSeconds * 1000,
      resetSuccessMessage: null,
    }),

  setResetToken: (resetToken) => set({ resetToken }),

  completeResetFlow: (
    message = "Your password has been reset. Please sign in with your new password."
  ) =>
    set({
      ...CLEARED_FLOW_STATE,
      resetSuccessMessage: message,
    }),

  clearResetSuccessMessage: () => set({ resetSuccessMessage: null }),

  resetFlow: () =>
    set({
      ...CLEARED_FLOW_STATE,
      resetSuccessMessage: null,
    }),
}));
