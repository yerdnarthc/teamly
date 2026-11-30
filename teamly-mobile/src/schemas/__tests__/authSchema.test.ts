import {
  forgotPasswordRequestSchema,
  forgotPasswordVerifySchema,
  forgotPasswordResetSchema,
} from "../authSchema";

describe("forgotPasswordRequestSchema", () => {
  it("trims valid email or username identifiers", () => {
    expect(
      forgotPasswordRequestSchema.parse({
        identifier: "  student@university.edu  ",
      })
    ).toEqual({ identifier: "student@university.edu" });

    expect(
      forgotPasswordRequestSchema.parse({ identifier: "  jdoe2026  " })
    ).toEqual({ identifier: "jdoe2026" });
  });

  it("rejects empty or whitespace-only identifiers", () => {
    const emptyRes = forgotPasswordRequestSchema.safeParse({ identifier: "" });
    expect(emptyRes.success).toBe(false);
    if (!emptyRes.success) {
      expect(emptyRes.error.issues[0].message).toBe(
        "Enter your student email or username."
      );
    }

    const whitespaceRes = forgotPasswordRequestSchema.safeParse({
      identifier: "   ",
    });
    expect(whitespaceRes.success).toBe(false);
  });
});

describe("forgotPasswordVerifySchema", () => {
  it("accepts a trimmed 6-digit numeric code", () => {
    expect(forgotPasswordVerifySchema.parse({ code: " 123456 " })).toEqual({
      code: "123456",
    });
  });

  it("rejects short, empty, or non-numeric codes", () => {
    for (const badCode of ["", "12345", "12345a", "1234567"]) {
      const res = forgotPasswordVerifySchema.safeParse({ code: badCode });
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0].message).toBe(
          "Enter the 6-digit verification code."
        );
      }
    }
  });
});

describe("forgotPasswordResetSchema", () => {
  it("accepts matching passwords with at least 8 characters", () => {
    expect(
      forgotPasswordResetSchema.parse({
        newPassword: "StrongPassword123!",
        confirmPassword: "StrongPassword123!",
      })
    ).toEqual({
      newPassword: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
    });
  });

  it("rejects passwords shorter than 8 characters or mismatched confirmations", () => {
    const shortRes = forgotPasswordResetSchema.safeParse({
      newPassword: "short",
      confirmPassword: "short",
    });
    expect(shortRes.success).toBe(false);
    if (!shortRes.success) {
      expect(shortRes.error.issues[0].message).toBe(
        "Password must be at least 8 characters."
      );
    }

    const mismatchRes = forgotPasswordResetSchema.safeParse({
      newPassword: "StrongPassword123!",
      confirmPassword: "DifferentPassword123!",
    });
    expect(mismatchRes.success).toBe(false);
    if (!mismatchRes.success) {
      expect(mismatchRes.error.issues[0].path).toEqual(["confirmPassword"]);
      expect(mismatchRes.error.issues[0].message).toBe(
        "Passwords do not match."
      );
    }
  });
});
