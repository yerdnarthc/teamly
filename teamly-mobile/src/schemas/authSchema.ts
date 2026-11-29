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

export const forgotPasswordVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code."),
});

export type ForgotPasswordVerifyValues = z.infer<
  typeof forgotPasswordVerifySchema
>;
