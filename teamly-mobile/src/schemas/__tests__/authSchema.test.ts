import { forgotPasswordRequestSchema } from "../authSchema";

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
