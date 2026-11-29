import { create } from "zustand";

interface PasswordResetState {
  identifier: string | null;
  resetToken: string | null;
  resendAvailableAt: number | null;
  setRequestSubmitted: (identifier: string, cooldownSeconds?: number) => void;
  setResetToken: (resetToken: string) => void;
  resetFlow: () => void;
}

export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  identifier: null,
  resetToken: null,
  resendAvailableAt: null,

  setRequestSubmitted: (identifier, cooldownSeconds = 60) =>
    set({
      identifier,
      resetToken: null,
      resendAvailableAt: Date.now() + cooldownSeconds * 1000,
    }),

  setResetToken: (resetToken) => set({ resetToken }),

  resetFlow: () =>
    set({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
    }),
}));
