import { create } from "zustand";

interface PasswordResetState {
  identifier: string | null;
  resendAvailableAt: number | null;
  setRequestSubmitted: (identifier: string, cooldownSeconds?: number) => void;
  resetFlow: () => void;
}

export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  identifier: null,
  resendAvailableAt: null,

  setRequestSubmitted: (identifier, cooldownSeconds = 60) =>
    set({
      identifier,
      resendAvailableAt: Date.now() + cooldownSeconds * 1000,
    }),

  resetFlow: () =>
    set({
      identifier: null,
      resendAvailableAt: null,
    }),
}));
