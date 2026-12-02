import { create } from "zustand";

export type CaptureToastKind = "created" | "updated";

export interface CaptureToastItem {
  id: string;
  kind: CaptureToastKind;
  assignmentId: number | null;
  title: string;
  subjectName: string | null;
  dueAt: string | null;
}

const MAX_TOAST_QUEUE = 5;
let nextToastSeq = 0;

interface CaptureToastState {
  queue: CaptureToastItem[];
  enqueue: (item: Omit<CaptureToastItem, "id">) => void;
  dismiss: (id?: string) => void;
  clear: () => void;
}

export const useCaptureToastStore = create<CaptureToastState>((set) => ({
  queue: [],

  enqueue: (item) => {
    nextToastSeq += 1;
    const toast: CaptureToastItem = {
      ...item,
      id: `capture-toast-${Date.now()}-${nextToastSeq}`,
    };
    set((state) => {
      const combined = [...state.queue, toast];
      return {
        queue:
          combined.length > MAX_TOAST_QUEUE
            ? combined.slice(combined.length - MAX_TOAST_QUEUE)
            : combined,
      };
    });
  },

  dismiss: (id) => {
    set((state) => {
      if (state.queue.length === 0) return state;
      if (id === undefined) {
        return { queue: state.queue.slice(1) };
      }
      return { queue: state.queue.filter((entry) => entry.id !== id) };
    });
  },

  clear: () => {
    set({ queue: [] });
  },
}));
