import { z } from "zod";

export const forgotPasswordRequestSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Enter your student email or username."),
});

export type ForgotPasswordRequestValues = z.infer<
  typeof forgotPasswordRequestSchema
>;
