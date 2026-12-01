import { assignmentFormSchema } from "../assignmentSchema";

describe("assignmentFormSchema", () => {
  const validPayload = {
    title: "  Lab 3 Report  ",
    instructions: "Submit PDF on Teams",
    subjectId: null,
    statusCode: "NOT_STARTED" as const,
    priorityCode: "MEDIUM" as const,
    hasDeadline: true,
    dueDate: new Date("2026-12-01T10:00:00Z"),
  };

  it("trims valid titles and accepts nullable subjectId", () => {
    const parsed = assignmentFormSchema.parse(validPayload);
    expect(parsed.title).toBe("Lab 3 Report");
    expect(parsed.subjectId).toBeNull();
  });

  it("rejects empty or whitespace-only titles", () => {
    const result = assignmentFormSchema.safeParse({
      ...validPayload,
      title: "   ",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Assignment title cannot be empty."
      );
    }
  });

  it("rejects invalid statusCode or priorityCode", () => {
    expect(
      assignmentFormSchema.safeParse({
        ...validPayload,
        statusCode: "ARCHIVED",
      }).success
    ).toBe(false);

    expect(
      assignmentFormSchema.safeParse({
        ...validPayload,
        priorityCode: "CRITICAL",
      }).success
    ).toBe(false);
  });
});
