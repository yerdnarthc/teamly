import { usePasswordResetStore } from "../passwordResetStore";

describe("usePasswordResetStore", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-30T00:00:00Z"));
    usePasswordResetStore.setState({
      identifier: null,
      resendAvailableAt: null,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("records identifier and 60s resend timestamp on request submission", () => {
    usePasswordResetStore.getState().setRequestSubmitted("student@school.edu");

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: "student@school.edu",
      resendAvailableAt: new Date("2026-11-30T00:01:00Z").getTime(),
    });
  });

  it("resets transient flow state", () => {
    usePasswordResetStore.getState().setRequestSubmitted("jdoe2026");

    usePasswordResetStore.getState().resetFlow();

    expect(usePasswordResetStore.getState()).toMatchObject({
      identifier: null,
      resendAvailableAt: null,
    });
  });
});
