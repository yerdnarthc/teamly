import { create } from "zustand";

export type DialogButtonStyle = "default" | "cancel" | "destructive";
export type DialogTone = "danger" | "info";

export interface DialogButton {
  text: string;
  style?: DialogButtonStyle;
  onPress?: () => void;
}

export interface DialogOptions {
  title: string;
  message?: string;
  tone?: DialogTone;
  buttons?: DialogButton[];
  cancelable?: boolean;
}

interface DialogState {
  visible: boolean;
  title: string;
  message: string;
  tone: DialogTone;
  buttons: DialogButton[];
  cancelable: boolean;
  show: (options: DialogOptions) => void;
  hide: () => void;
}

const DEFAULT_BUTTONS: DialogButton[] = [{ text: "OK", style: "default" }];
const ERROR_TITLE_RE = /\b(failed|error)\b/i;

export const useDialogStore = create<DialogState>((set) => ({
  visible: false,
  title: "",
  message: "",
  tone: "info",
  buttons: DEFAULT_BUTTONS,
  cancelable: true,
  show: (options) => {
    const resolvedButtons =
      options.buttons && options.buttons.length > 0
        ? options.buttons
        : DEFAULT_BUTTONS;
    const isDanger =
      resolvedButtons.some((btn) => btn.style === "destructive") ||
      ERROR_TITLE_RE.test(options.title);
    const resolvedTone: DialogTone = options.tone ?? (isDanger ? "danger" : "info");

    set({
      visible: true,
      title: options.title,
      message: options.message ?? "",
      tone: resolvedTone,
      buttons: resolvedButtons,
      cancelable: options.cancelable ?? true,
    });
  },
  hide: () => {
    set({ visible: false });
  },
}));

/**
 * Displays a Soft Minimalist confirmation or feedback dialog via AppDialogHost.
 */
export function showAlertDialog(
  title: string,
  message?: string,
  buttons?: DialogButton[],
  options?: { tone?: DialogTone; cancelable?: boolean }
): void {
  useDialogStore.getState().show({
    title,
    message,
    buttons,
    tone: options?.tone,
    cancelable: options?.cancelable,
  });
}
