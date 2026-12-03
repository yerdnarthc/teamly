import React from "react";
import { act, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  defaultMergePatch,
  isAbortError,
  useCoalescedMutation,
} from "../useCoalescedMutation";

describe("isAbortError", () => {
  it("recognizes CanceledError, AbortError, and ERR_CANCELED", () => {
    expect(isAbortError({ name: "CanceledError" })).toBe(true);
    expect(isAbortError({ name: "AbortError" })).toBe(true);
    expect(isAbortError({ code: "ERR_CANCELED" })).toBe(true);
  });

  it("returns false for regular errors and non-objects", () => {
    expect(isAbortError(new Error("boom"))).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError("CanceledError")).toBe(false);
  });
});

describe("defaultMergePatch", () => {
  it("shallow-merges plain objects and gives precedence to next", () => {
    expect(
      defaultMergePatch({ status: "IN_PROGRESS", priority: "LOW" }, { priority: "HIGH" })
    ).toEqual({ status: "IN_PROGRESS", priority: "HIGH" });
  });

  it("replaces non-plain-object values with next", () => {
    expect(defaultMergePatch(["a"], ["b"])).toEqual(["b"]);
  });
});

describe("useCoalescedMutation hook", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("coalesces rapid inline-option bursts across optimistic re-renders into 1 call", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ["prefs"] as const;
    qc.setQueryData(key, { enabled: true, leadHours: 24 });

    const mutationFn = jest.fn(async (patch: { enabled?: boolean; leadHours?: number }) => ({
      enabled: patch.enabled ?? true,
      leadHours: patch.leadHours ?? 24,
    }));

    let triggerRef!: (patch: { enabled?: boolean; leadHours?: number }) => void;

    function Harness() {
      const { trigger } = useCoalescedMutation<
        { enabled: boolean; leadHours: number },
        { enabled?: boolean; leadHours?: number }
      >({
        queryKey: ["prefs"],
        mutationKey: ["prefs"],
        debounceMs: 350,
        mutationFn: (patch) => mutationFn(patch),
        applyOptimistic: (cur, patch) => ({ ...cur, ...patch }),
        isNoOp: (a, b) => a.enabled === b.enabled && a.leadHours === b.leadHours,
      });
      triggerRef = trigger;
      return null;
    }

    await render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>
    );

    await act(async () => {
      triggerRef({ enabled: false });
      triggerRef({ leadHours: 12 });
    });

    expect(mutationFn).not.toHaveBeenCalled();
    expect(qc.getQueryData(key)).toEqual({ enabled: false, leadHours: 12 });

    await act(async () => {
      jest.advanceTimersByTime(350);
      await Promise.resolve();
    });

    expect(mutationFn).toHaveBeenCalledTimes(1);
    expect(mutationFn).toHaveBeenCalledWith({ enabled: false, leadHours: 12 });
    qc.clear();
  });

  it("skips network call when burst settles back to confirmed server state", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ["prefs"] as const;
    qc.setQueryData(key, { enabled: true });

    const mutationFn = jest.fn(async (p: { enabled: boolean }) => p);

    let triggerRef!: (patch: { enabled: boolean }) => void;

    function Harness() {
      const { trigger } = useCoalescedMutation<{ enabled: boolean }, { enabled: boolean }>({
        queryKey: ["prefs"],
        mutationKey: ["prefs"],
        debounceMs: 350,
        mutationFn,
        applyOptimistic: (cur, patch) => ({ ...cur, ...patch }),
        isNoOp: (a, b) => a.enabled === b.enabled,
      });
      triggerRef = trigger;
      return null;
    }

    await render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>
    );

    await act(async () => {
      triggerRef({ enabled: false });
      triggerRef({ enabled: true });
    });

    await act(async () => {
      jest.advanceTimersByTime(350);
      await Promise.resolve();
    });

    expect(mutationFn).not.toHaveBeenCalled();
    qc.clear();
  });
});
