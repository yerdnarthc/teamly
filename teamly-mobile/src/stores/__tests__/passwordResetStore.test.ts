import { usePasswordResetStore } from "../passwordResetStore";

describe("usePasswordResetStore", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-30T00:00:00Z"));
    usePasswordResetStore.setState({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage: null,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("records identifier and 60s resend timestamp on request submission and clears prior resetToken", () => {
    usePasswordResetStore.getState().setResetToken("stale-token");
    usePasswordResetStore.getState().setRequestSubmitted("student@school.edu");

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: "student@school.edu",
      resetToken: null,
      resendAvailableAt: new Date("2026-11-30T00:01:00Z").getTime(),
    });
  });

  it("stores resetToken in memory via setResetToken", () => {
    usePasswordResetStore.getState().setRequestSubmitted("student@school.edu");
    usePasswordResetStore.getState().setResetToken("opaque-reset-token");

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: "student@school.edu",
      resetToken: "opaque-reset-token",
    });
  });

  it("resets transient flow state", () => {
    usePasswordResetStore.getState().setRequestSubmitted("jdoe2026");
    usePasswordResetStore.getState().setResetToken("opaque-reset-token");

    usePasswordResetStore.getState().resetFlow();

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage: null,
    });
  });

  it("clears sensitive fields and sets one-shot success banner via completeResetFlow", () => {
    usePasswordResetStore.getState().setRequestSubmitted("student@school.edu");
    usePasswordResetStore.getState().setResetToken("opaque-reset-token");

    usePasswordResetStore
      .getState()
      .completeResetFlow("Your password has been reset.");

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: null,
      resetToken: null,
      resendAvailableAt: null,
      resetSuccessMessage: "Your password has been reset.",
    });

    usePasswordResetStore.getState().clearResetSuccessMessage();
    expect(usePasswordResetStore.getState().resetSuccessMessage).toBeNull();
  });
});
