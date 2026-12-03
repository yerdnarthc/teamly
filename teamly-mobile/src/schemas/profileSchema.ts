import { z } from "zod";

export const profileFormSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(1, "Enter your first name.")
    .max(80, "First name must be 80 characters or fewer."),
  last_name: z
    .string()
    .trim()
    .max(80, "Last name must be 80 characters or fewer."),
  bio: z
    .string()
    .trim()
    .max(500, "Academic bio must be 500 characters or fewer."),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;
