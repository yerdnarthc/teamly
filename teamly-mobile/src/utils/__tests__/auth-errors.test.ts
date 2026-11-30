import { resolveLoginError } from "@/utils/auth-errors";

describe("resolveLoginError", () => {
  it("returns invalid credentials message on 401", () => {
    const result = resolveLoginError({
      response: {
        status: 401,
        data: { detail: "No active account found with the given credentials" },
      },
    });
    expect(result).toEqual({
      formError:
        "Incorrect username or password. Double-check your credentials or reset your password.",
      fieldErrors: {},
    });
  });

  it("maps field errors on 400 without overriding with banner when only fields fail", () => {
    const result = resolveLoginError({
      response: {
        status: 400,
        data: {
          username: ["This field may not be blank."],
          password: ["This field is required."],
        },
      },
    });
    expect(result).toEqual({
      formError: null,
      fieldErrors: {
        username: "This field may not be blank.",
        password: "This field is required.",
      },
    });
  });

  it("returns generic validation fallback on 400 with empty body", () => {
    const result = resolveLoginError({
      response: { status: 400, data: {} },
    });
    expect(result).toEqual({
      formError: "Please check your username and password and try again.",
      fieldErrors: {},
    });
  });

  it("returns 403 message using detail when available or fallback", () => {
    expect(
      resolveLoginError({
        response: { status: 403, data: { detail: "Account suspended." } },
      })
    ).toEqual({
      formError: "Account suspended.",
      fieldErrors: {},
    });

    expect(
      resolveLoginError({
        response: { status: 403, data: {} },
      })
    ).toEqual({
      formError:
        "Access denied. Your account may be inactive — contact support if this continues.",
      fieldErrors: {},
    });
  });

  it("returns rate-limit message on 429", () => {
    expect(
      resolveLoginError({
        response: { status: 429, data: { detail: "Request was throttled." } },
      })
    ).toEqual({
      formError:
        "Too many sign-in attempts. Please wait a moment and try again.",
      fieldErrors: {},
    });
  });

  it("returns server trouble message on 500 and 503", () => {
    for (const status of [500, 503]) {
      expect(
        resolveLoginError({
          response: { status, data: "Internal Server Error" },
        })
      ).toEqual({
        formError:
          "Teamly is having trouble right now. Please try again in a moment.",
        fieldErrors: {},
      });
    }
  });

  it("returns timeout message on ECONNABORTED without response", () => {
    expect(resolveLoginError({ code: "ECONNABORTED" })).toEqual({
      formError: "Sign-in timed out. Check your connection and try again.",
      fieldErrors: {},
    });
  });

  it("returns network error message when no response is present", () => {
    expect(resolveLoginError(new Error("Network Error"))).toEqual({
      formError:
        "Unable to reach the server. Check your connection and try again.",
      fieldErrors: {},
    });
  });
});
