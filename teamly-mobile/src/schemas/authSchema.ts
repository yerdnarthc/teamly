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

export const forgotPasswordResetSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type ForgotPasswordResetValues = z.infer<
  typeof forgotPasswordResetSchema
>;
