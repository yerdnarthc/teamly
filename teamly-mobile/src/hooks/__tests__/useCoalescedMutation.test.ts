import { defaultMergePatch, isAbortError } from "../useCoalescedMutation";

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
